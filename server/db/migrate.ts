import fs from "fs";
import path from "path";
import bcrypt from "bcryptjs";
import dotenv from "dotenv";
import { getDbPool } from "./pool";
import { DEFAULT_CMS_CONFIG, DEFAULT_HOMEPAGE_CLASSES } from "../../src/constants/defaultCms";
import { repairMojibakeFilename } from "../utils/filenameUtils";

dotenv.config();

export async function runMigrationsAndSeeds() {
  const pool = getDbPool();
  if (!pool) {
    console.warn("[Migration] Database pool is not initialized. Skipping DB migrations.");
    return;
  }

  try {
    // Recover SQLite course_tickets if a prior interrupted rename left course_tickets_v2 behind
    try {
      const [v2Exists]: [any[], any] = await pool.query(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'course_tickets_v2'"
      );
      const [mainExists]: [any[], any] = await pool.query(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'course_tickets'"
      );
      if (Array.isArray(v2Exists) && v2Exists.length > 0 && (!Array.isArray(mainExists) || mainExists.length === 0)) {
        await pool.query("ALTER TABLE course_tickets_v2 RENAME TO course_tickets");
        console.log("[Migration] Recovered course_tickets from course_tickets_v2.");
      }
    } catch {
      // Non-SQLite (MySQL) ignores sqlite_master check
    }

    console.log("[Migration] Checking and running schema migrations...");
    const migrationsDir = path.join(process.cwd(), "database", "migrations");
    if (fs.existsSync(migrationsDir)) {
      const sqlFiles = fs.readdirSync(migrationsDir).filter(f => f.endsWith(".sql")).sort();
      for (const file of sqlFiles) {
        const sqlContent = fs.readFileSync(path.join(migrationsDir, file), "utf-8");
        const cleanSql = sqlContent
          .split("\n")
          .filter(line => !line.trim().startsWith("--"))
          .join("\n");

        const statements = cleanSql
          .split(";")
          .map(s => s.trim())
          .filter(s => s.length > 0);

        for (const statement of statements) {
          try {
            await pool.query(statement);
          } catch (stmtErr: any) {
            const msg = String(stmtErr.message || "");
            const lowerMsg = msg.toLowerCase();
            if (
              !lowerMsg.includes("already exists") &&
              !lowerMsg.includes("duplicate column") &&
              !lowerMsg.includes("duplicate key") &&
              !lowerMsg.includes("duplicate foreign key") &&
              !lowerMsg.includes("can't drop") &&
              !lowerMsg.includes("check that column/key exists")
            ) {
              console.warn(`[Migration Warning ${file}]: ${msg}`);
            }
          }
        }
      }
      console.log("[Migration] Schema tables and extensions verified successfully.");
    }

    // Ensure login_history.user_id is nullable to support failed unknown logins
    try {
      await pool.query("ALTER TABLE `login_history` MODIFY COLUMN `user_id` VARCHAR(50) DEFAULT NULL");
    } catch {
      // Ignore if table does not exist yet or already altered
    }

    // SQLite-safe nullable course_id & student_id migration for teacher-to-admin tickets (MySQL uses ALTER TABLE MODIFY COLUMN in 008)
    try {
      const [pragmaRows]: [any[], any] = await pool.query("PRAGMA table_info(course_tickets)");
      if (Array.isArray(pragmaRows) && pragmaRows.length > 0) {
        const courseIdCol = pragmaRows.find((c: any) => c.name === "course_id");
        const studentIdCol = pragmaRows.find((c: any) => c.name === "student_id");
        if (courseIdCol?.notnull === 1 || studentIdCol?.notnull === 1) {
          await pool.query("PRAGMA foreign_keys = OFF");
          await pool.query("DROP TABLE IF EXISTS course_tickets_v2");
          await pool.query(`
            CREATE TABLE IF NOT EXISTS course_tickets_v2 (
              id VARCHAR(50) NOT NULL PRIMARY KEY,
              ticket_number VARCHAR(40) NOT NULL UNIQUE,
              course_id VARCHAR(50) DEFAULT NULL,
              student_id VARCHAR(50) DEFAULT NULL,
              teacher_id VARCHAR(50) DEFAULT NULL,
              subject VARCHAR(255) NOT NULL,
              status VARCHAR(30) NOT NULL DEFAULT 'Open',
              student_unread_count INT NOT NULL DEFAULT 0,
              teacher_unread_count INT NOT NULL DEFAULT 1,
              admin_unread_count INT NOT NULL DEFAULT 0,
              ticket_type VARCHAR(30) NOT NULL DEFAULT 'student_course',
              creator_id VARCHAR(50) DEFAULT NULL,
              creator_role VARCHAR(30) NOT NULL DEFAULT 'Student',
              category VARCHAR(80) DEFAULT 'General',
              priority VARCHAR(30) DEFAULT 'Normal',
              last_message_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
              created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
              updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
              deleted_at TIMESTAMP NULL DEFAULT NULL
            )
          `);
          await pool.query(`
            INSERT INTO course_tickets_v2 (
              id, ticket_number, course_id, student_id, teacher_id, subject, status,
              student_unread_count, teacher_unread_count, admin_unread_count,
              ticket_type, creator_id, creator_role, category, priority,
              last_message_at, created_at, updated_at, deleted_at
            )
            SELECT
              id, ticket_number, course_id, student_id, teacher_id, subject, status,
              COALESCE(student_unread_count, 0), COALESCE(teacher_unread_count, 0), COALESCE(admin_unread_count, 0),
              COALESCE(ticket_type, 'student_course'), COALESCE(creator_id, student_id), COALESCE(creator_role, 'Student'),
              COALESCE(category, 'General'), COALESCE(priority, 'Normal'),
              last_message_at, created_at, updated_at, deleted_at
            FROM course_tickets
          `);
          await pool.query("DROP TABLE course_tickets");
          await pool.query("ALTER TABLE course_tickets_v2 RENAME TO course_tickets");
          await pool.query("PRAGMA foreign_keys = ON");
          console.log("[Migration] Upgraded course_tickets to allow nullable course_id/student_id for teacher support tickets.");
        }
      }
    } catch {
      // Non-SQLite (MySQL) uses ALTER TABLE MODIFY COLUMN from migration 008
    }

    // Safe, reversible UTF-8 mojibake filename repair pass (never modifies physical file_path/stored_name or valid UTF-8/ASCII)
    const repairTargets: Array<{ table: string; idCol: string; nameCol: string }> = [
      { table: "resources", idCol: "id", nameCol: "file_name" },
      { table: "assignment_files", idCol: "id", nameCol: "file_name" },
      { table: "assignment_submissions", idCol: "id", nameCol: "submitted_file_name" },
      { table: "assignment_submissions", idCol: "id", nameCol: "corrected_file_name" },
      { table: "course_ticket_messages", idCol: "id", nameCol: "attachment_name" }
    ];
    for (const target of repairTargets) {
      try {
        const [rows]: [any[], any] = await pool.query(
          `SELECT \`${target.idCol}\` as row_id, \`${target.nameCol}\` as raw_name FROM \`${target.table}\` WHERE \`${target.nameCol}\` IS NOT NULL AND \`${target.nameCol}\` != ''`
        );
        let repairedCount = 0;
        for (const r of rows || []) {
          const original = String(r.raw_name || "");
          const repaired = repairMojibakeFilename(original);
          if (repaired && repaired !== original) {
            await pool.query(
              `UPDATE \`${target.table}\` SET \`${target.nameCol}\` = ? WHERE \`${target.idCol}\` = ?`,
              [repaired, r.row_id]
            );
            repairedCount++;
          }
        }
        if (repairedCount > 0) {
          console.log(`[Migration] Safely repaired ${repairedCount} mojibake filename(s) in ${target.table}.${target.nameCol}.`);
        }
      } catch {
        // Table or column may not exist yet
      }
    }

    // Ensure submission_history.changed_by is nullable and uses ON DELETE SET NULL so permanent user deletion preserves grading history
    try {
      const [fkRows]: [any[], any] = await pool.query(`
        SELECT kcu.CONSTRAINT_NAME, rc.DELETE_RULE
        FROM information_schema.KEY_COLUMN_USAGE kcu
        INNER JOIN information_schema.REFERENTIAL_CONSTRAINTS rc
          ON kcu.CONSTRAINT_SCHEMA = rc.CONSTRAINT_SCHEMA
         AND kcu.CONSTRAINT_NAME = rc.CONSTRAINT_NAME
        WHERE kcu.TABLE_SCHEMA = DATABASE()
          AND kcu.TABLE_NAME = 'submission_history'
          AND kcu.COLUMN_NAME = 'changed_by'
          AND kcu.REFERENCED_TABLE_NAME = 'users'
      `);
      let hasSetNullFk = false;
      for (const fk of fkRows || []) {
        if (String(fk.DELETE_RULE).toUpperCase() === "SET NULL") {
          hasSetNullFk = true;
        } else if (fk.CONSTRAINT_NAME) {
          await pool.query(`ALTER TABLE \`submission_history\` DROP FOREIGN KEY \`${fk.CONSTRAINT_NAME}\``);
        }
      }
      await pool.query("ALTER TABLE `submission_history` MODIFY COLUMN `changed_by` VARCHAR(50) DEFAULT NULL");
      if (!hasSetNullFk) {
        await pool.query(
          "ALTER TABLE `submission_history` ADD CONSTRAINT `fk_submission_history_changed_by` FOREIGN KEY (`changed_by`) REFERENCES `users` (`id`) ON DELETE SET NULL"
        );
      }
    } catch {
      // Ignore in fallback mode or if table does not exist yet
    }

    // Seed Roles (RBAC: Administrator, Teacher, Student, User)
    const [rolesCount]: [any[], any] = await pool.query("SELECT COUNT(*) as count FROM roles");
    if (rolesCount[0].count === 0) {
      console.log("[Migration] Seeding standard RBAC roles...");
      await pool.query(`
        INSERT INTO roles (id, name, description) VALUES
        (1, 'Administrator', 'Full system access and LMS management'),
        (2, 'Teacher', 'Manage assigned courses, students, grading and sessions'),
        (3, 'Student', 'Enroll in courses, view lessons, submit assignments'),
        (4, 'User', 'Standard registered academy user with public portal access')
      `);
    } else {
      // Ensure 'User' role exists in existing databases
      const [userRoleExists]: [any[], any] = await pool.query("SELECT id FROM roles WHERE name = 'User' LIMIT 1");
      if (userRoleExists.length === 0) {
        console.log("[Migration] Adding missing 'User' role to roles table...");
        await pool.query("INSERT INTO roles (name, description) VALUES ('User', 'Standard registered academy user with public portal access')");
      }
    }

    // Canonical Master Administrator Synchronization from process.env.ADMIN_EMAIL and process.env.ADMIN_PASSWORD
    const [adminRoleRows]: [any[], any] = await pool.query(
      "SELECT id FROM roles WHERE name = 'Administrator' LIMIT 1"
    );
    const adminRoleId = adminRoleRows.length > 0 ? adminRoleRows[0].id : 1;

    const configuredAdminEmail = process.env.ADMIN_EMAIL ? process.env.ADMIN_EMAIL.trim().toLowerCase() : "admin@roozzero.info";
    const configuredAdminPassword = process.env.ADMIN_PASSWORD || "Admin@123";

    // Look up existing Administrator by canonical role, not old email
    const [adminUsers]: [any[], any] = await pool.query(
      `SELECT u.id, u.username, u.email, u.password_hash, u.role_id, u.status
       FROM users u
       JOIN roles r ON r.id = u.role_id
       WHERE r.name = 'Administrator'
       LIMIT 1`
    );

    if (adminUsers.length === 0) {
      if (configuredAdminEmail && configuredAdminPassword) {
        console.log(`[Migration] Initializing canonical Administrator account (${configuredAdminEmail})...`);
        const hashedPassword = await bcrypt.hash(configuredAdminPassword, 10);
        await pool.query(`
          INSERT INTO users (id, username, email, password_hash, role_id, name, title_prefix, department, specialization, bio, status)
          VALUES ('admin-1', 'admin', ?, ?, ?, 'Roozbeh Tavakoli', 'Mr.', 'LMS Administration', 'System Architect & Super Admin', 'Academy director and full stack software architect.', 'Active')
        `, [configuredAdminEmail, hashedPassword, adminRoleId]);
      }
    } else {
      const existingAdmin = adminUsers[0];
      const adminId = existingAdmin.id;

      // Synchronize Email from process.env.ADMIN_EMAIL if configured and different
      if (process.env.ADMIN_EMAIL && configuredAdminEmail !== (existingAdmin.email || "").trim().toLowerCase()) {
        const [conflictRows]: [any[], any] = await pool.query(
          "SELECT id FROM users WHERE email = ? AND id != ? LIMIT 1",
          [configuredAdminEmail, adminId]
        );
        if (conflictRows.length > 0) {
          console.error(`[Migration Error] Configured ADMIN_EMAIL (${configuredAdminEmail}) is already in use by user ID: ${conflictRows[0].id}. Skipping email update.`);
        } else {
          await pool.query("UPDATE users SET email = ? WHERE id = ?", [configuredAdminEmail, adminId]);
          console.log(`[Migration] Updated Administrator email to configured ADMIN_EMAIL (${configuredAdminEmail}).`);
        }
      }

      // Synchronize Password from process.env.ADMIN_PASSWORD if configured
      if (configuredAdminPassword) {
        let needsPasswordUpdate = false;
        const currentHash = existingAdmin.password_hash || "";

        // Check if existing hash is invalid, plaintext, or does not match configured password
        const isBcryptFormat = currentHash.startsWith("$2a$") || currentHash.startsWith("$2b$") || currentHash.startsWith("$2y$");
        if (!isBcryptFormat) {
          needsPasswordUpdate = true;
        } else if (process.env.ADMIN_PASSWORD) {
          try {
            const matches = await bcrypt.compare(configuredAdminPassword, currentHash);
            if (!matches) {
              needsPasswordUpdate = true;
            }
          } catch {
            needsPasswordUpdate = true;
          }
        }

        if (needsPasswordUpdate) {
          const newHashedPassword = await bcrypt.hash(configuredAdminPassword, 10);
          await pool.query("UPDATE users SET password_hash = ? WHERE id = ?", [newHashedPassword, adminId]);
          console.log("[Migration] Synchronized Administrator password.");
        }
      }
    }

    // Remove unintended demo users (@academy.local), demo courses, and recalculate real course enrollment counts
    try {
      await pool.query(
        "UPDATE courses SET teacher_id = NULL WHERE teacher_id IN ('teacher-1', 'stu-1', 'stu-2')"
      );
      await pool.query(
        "DELETE FROM users WHERE id IN ('teacher-1', 'stu-1', 'stu-2') OR email IN ('teacher@academy.local', 'student@academy.local', 'courtney.henry@academy.local', 'cody.fisher@academy.local')"
      );
      await pool.query(
        "DELETE FROM course_seasons WHERE id IN ('season-lumin', 'season-apex', 'season-bgbunty', 'season-hunt', 'season-wordpress') AND NOT EXISTS (SELECT 1 FROM enrollments e WHERE e.season_id = course_seasons.id)"
      );
      await pool.query(
        "DELETE FROM courses WHERE id IN ('lumin', 'apex', 'bgbunty', 'hunt', 'wordpress') AND NOT EXISTS (SELECT 1 FROM enrollments e WHERE e.course_id = courses.id)"
      );
      await pool.query(
        "DELETE FROM cms_classes WHERE id IN ('lumin', 'apex', 'bgbunty', 'hunt', 'wordpress')"
      );
      await pool.query(
        "UPDATE courses SET students_count = (SELECT COUNT(*) FROM enrollments e INNER JOIN users u ON e.student_id = u.id WHERE e.course_id = courses.id AND e.status IN ('Active', 'Completed') AND u.deleted_at IS NULL)"
      );
    } catch (cleanupErr: any) {
      console.warn("[Migration Cleanup Notice]:", cleanupErr.message);
    }

    // Seed Course Categories
    const [catCount]: [any[], any] = await pool.query("SELECT COUNT(*) as count FROM course_categories");
    if (catCount[0].count === 0) {
      console.log("[Migration] Seeding default course categories...");
      await pool.query(`
        INSERT INTO course_categories (id, name, slug, description) VALUES
        (1, 'Web Development', 'web-development', 'Modern web engineering and frameworks'),
        (2, 'Cybersecurity', 'cybersecurity', 'Web security, ethical hacking and defense'),
        (3, 'CMS & WordPress', 'cms-wordpress', 'Website building, eCommerce and CMS tools'),
        (4, 'UI/UX & Design Systems', 'ui-ux-design', 'Interface design, design systems, and user experience')
      `);
    } else {
      await pool.query(`
        INSERT IGNORE INTO course_categories (id, name, slug, description) VALUES
        (4, 'UI/UX & Design Systems', 'ui-ux-design', 'Interface design, design systems, and user experience')
      `).catch(() => {});
    }

    // Seed Default CMS Settings
    const [cmsGenCount]: [any[], any] = await pool.query("SELECT COUNT(*) as count FROM cms_general_settings");
    if (cmsGenCount[0].count === 0) {
      console.log("[Migration] Seeding default CMS settings...");
      const g = DEFAULT_CMS_CONFIG.general;
      await pool.query(`
        INSERT INTO cms_general_settings (id, website_title, website_description, academy_logo, primary_color, secondary_color, accent_color, default_font, enable_dark_theme, maintenance_mode)
        VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `, [g.websiteTitle, g.websiteDescription, g.academyLogo || null, g.primaryColor, g.secondaryColor, g.accentColor, g.defaultFont, g.enableDarkTheme ? 1 : 0, g.maintenanceMode ? 1 : 0]);

      const cms: any = DEFAULT_CMS_CONFIG;
      const h = cms.hero || {};
      await pool.query(`
        INSERT INTO cms_hero_section (id, background_image, overlay_opacity, overlay_color, hero_title, hero_subtitle, animated_texts, cta_button_text, cta_button_link, typing_speed, loop_typing, cursor_style, fade_animation)
        VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `, [h.backgroundImage || h.heroImage, h.overlayOpacity || "0.4", h.overlayColor || "#000000", h.heroTitle || h.headline, h.heroSubtitle || h.subtitle, (h.animatedTexts || []).join(", "), h.ctaButtonText || "Explore", h.ctaButtonLink || "#classes", h.typingSpeed || 50, h.loopTyping ? 1 : 0, h.cursorStyle || "emerald", h.fadeAnimation ? 1 : 0]);

      const ab = cms.aboutMe || cms.about || {};
      await pool.query(`
        INSERT INTO cms_about_me (id, section_title, subtitle, description, personal_image, social_links_json)
        VALUES (1, ?, ?, ?, ?, ?)
      `, [ab.title || ab.sectionTitle || "About Me", ab.badge || ab.subtitle || "", ab.bio || ab.description || "", ab.portraitImage || ab.personalImage || null, JSON.stringify(ab.socialLinks || {})]);

      if (Array.isArray(ab.cards)) {
        for (let idx = 0; idx < ab.cards.length; idx++) {
          const card = ab.cards[idx];
          await pool.query(`INSERT INTO cms_about_statistics (label, value, display_order) VALUES (?, ?, ?)`, [card.tag || card.badgeText, card.statNumber, idx]);
        }
      }

      const skillsList = Array.isArray(cms.skills?.skills) ? cms.skills.skills : (Array.isArray(cms.skills) ? cms.skills : []);
      for (let s of skillsList) {
        await pool.query(`INSERT INTO cms_skills (id, name, percentage, icon, enabled, display_order) VALUES (?, ?, ?, ?, ?, ?)`,
          [s.id, s.name, s.percentage, s.icon || "Code", s.enabled ? 1 : 1, s.displayOrder || 0]);
      }

      const projectsList = Array.isArray(cms.projects?.projects) ? cms.projects.projects : (Array.isArray(cms.projects) ? cms.projects : []);
      for (let p of projectsList) {
        await pool.query(`INSERT INTO cms_projects (id, title, description, cover_image, gallery_images_json, technologies_json, github_link, live_demo_link, category, display_order, featured) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [p.id, p.title, p.description, p.coverImage, JSON.stringify(p.galleryImages || []), JSON.stringify(p.technologies || []), p.githubLink, p.liveDemoLink, p.category, p.displayOrder || 0, p.featured ? 1 : 0]);
      }

      const testimonialsList = Array.isArray(cms.testimonials?.testimonials) ? cms.testimonials.testimonials : (Array.isArray(cms.students) ? cms.students : []);
      for (let t of testimonialsList) {
        await pool.query(`INSERT INTO cms_testimonials (id, student_photo, student_name, course, rating, review, display_order) VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [t.id, t.studentPhoto || t.avatar, t.studentName || t.name, t.course || "", t.rating || 5, t.review || t.comment, t.displayOrder || 0]);
      }

      const co = cms.contact || {};
      await pool.query(`INSERT INTO cms_contact_settings (id, title, description, email, phone, address, telegram, instagram, linkedin, github, submission_recipient_email) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [co.title || "", co.description || "", co.email || "", co.phone || "", co.address || "", co.telegramUrl || co.telegram || "", co.instagramUrl || co.instagram || "", co.linkedinUrl || co.linkedin || "", co.githubUrl || co.github || "", co.email || ""]);

      const fo = cms.footer || {};
      await pool.query(`INSERT INTO cms_footer_settings (id, logo, animated_text, copyright, footer_button_text, footer_button_link, footer_description, navigation_links_json, social_links_json) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [fo.logo || "", fo.animatedText || "", fo.copyright || "", fo.footerButtonText || "", fo.footerButtonLink || "", fo.footerDescription || "", JSON.stringify(fo.navigationLinks || []), JSON.stringify(fo.socialLinks || [])]);

      const se = cms.seo || {};
      await pool.query(`INSERT INTO cms_seo_settings (id, homepage_title, meta_description, keywords, og_title, og_description, og_image, canonical_url, robots_settings) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [se.homepageTitle || "", se.metaDescription || "", se.keywords || "", se.ogTitle || "", se.ogDescription || "", se.ogImage || "", se.canonicalUrl || "", se.robotsSettings || ""]);
    }

    console.log("[Migration] Database setup and seed verification completed successfully.");
  } catch (err: any) {
    console.error(`[Migration Error]: ${err.message}`);
    throw err;
  }
}
