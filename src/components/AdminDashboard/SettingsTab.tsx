import React, { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  User,
  Palette,
  Shield,
  Camera,
  Trash2,
  Lock,
  Mail,
  Phone,
  Save,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  Moon,
  Sun,
  Monitor,
  Key,
  Settings,
  Clock,
  Sliders
} from "lucide-react";
import { adminApi } from "../../lib/api";
import SaveConfirmationToast, { SaveToastPayload } from "../common/SaveConfirmationToast";

interface AdminSettingsTabProps {
  profile: {
    id?: string;
    name?: string;
    username?: string;
    email?: string;
    phone?: string;
    photo?: string;
    avatarUrl?: string;
    bio?: string;
    department?: string;
    theme?: string;
    titlePrefix?: string;
    specialization?: string;
    [key: string]: any;
  };
  onSaveProfile: (profile: any) => void;
  showCustomToast: (msg: string, type?: "success" | "info" | "warning") => void;
}

type SettingsSection = "Account" | "Appearance" | "Security";

const ADMIN_THEME_KEY = "roozzero_admin_theme";
const ADMIN_DENSITY_KEY = "roozzero_admin_density";

export default function SettingsTab({
  profile,
  onSaveProfile,
  showCustomToast
}: AdminSettingsTabProps) {
  const [activeSection, setActiveSection] = useState<SettingsSection>("Account");

  const nameParts = (profile.name || "").split(" ");
  const initialFirstName = nameParts[0] || "";
  const initialLastName = nameParts.slice(1).join(" ") || "";

  // Account & Profile State
  const [firstName, setFirstName] = useState(initialFirstName);
  const [lastName, setLastName] = useState(initialLastName);
  const [username, setUsername] = useState(profile.username || "admin");
  const [email, setEmail] = useState(profile.email || "admin@roozzero.info");
  const [phone, setPhone] = useState((profile.phone || "").replace(/^\+98\s?/, ""));
  const [accountErrors, setAccountErrors] = useState<Record<string, string>>({});
  const [isSavingAccount, setIsSavingAccount] = useState(false);

  const [profilePic, setProfilePic] = useState<string>(profile.photo || profile.avatarUrl || "");
  const [bio, setBio] = useState(profile.bio || "");
  const [department, setDepartment] = useState(profile.department || "LMS Administration");
  const [specialization, setSpecialization] = useState(profile.specialization || "Super Admin");
  const [titlePrefix, setTitlePrefix] = useState(profile.titlePrefix || "Mr.");
  const [dragOver, setDragOver] = useState(false);
  const [isPhotoUploading, setIsPhotoUploading] = useState(false);
  const [photoUploadProgress, setPhotoUploadProgress] = useState(0);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [isSavingProfileData, setIsSavingProfileData] = useState(false);
  const [saveToast, setSaveToast] = useState<SaveToastPayload | null>(null);
  const [accountSaveError, setAccountSaveError] = useState<string | null>(null);
  const [profileSaveError, setProfileSaveError] = useState<string | null>(null);
  const bioTextareaRef = useRef<HTMLTextAreaElement>(null);

  const showSaveResult = (type: "success" | "error", message: string) => {
    setSaveToast({ id: Date.now(), type, message });
    showCustomToast(message, type === "success" ? "success" : "warning");
  };

  // Appearance State (persisted in localStorage and applied consistently)
  const [theme, setTheme] = useState<"dark" | "light" | "system">(() => {
    try {
      const saved = localStorage.getItem(ADMIN_THEME_KEY);
      if (saved === "dark" || saved === "light" || saved === "system") return saved;
    } catch {
      // ignore
    }
    return (profile.theme as any) || "dark";
  });

  const [density, setDensity] = useState<"comfortable" | "compact">(() => {
    try {
      const saved = localStorage.getItem(ADMIN_DENSITY_KEY);
      if (saved === "comfortable" || saved === "compact") return saved;
    } catch {
      // ignore
    }
    return "comfortable";
  });

  // Security State
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [loginHistory, setLoginHistory] = useState<any[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);

  // Sync incoming profile prop changes
  useEffect(() => {
    if (profile) {
      const parts = (profile.name || "").split(" ");
      setFirstName(parts[0] || "");
      setLastName(parts.slice(1).join(" ") || "");
      setUsername(profile.username || "admin");
      setEmail(profile.email || "admin@roozzero.info");
      setPhone((profile.phone || "").replace(/^\+98\s?/, ""));
      setProfilePic(profile.photo || profile.avatarUrl || "");
      setBio(profile.bio || "");
      setDepartment(profile.department || "LMS Administration");
      setSpecialization(profile.specialization || "Super Admin");
      setTitlePrefix(profile.titlePrefix || "Mr.");
    }
  }, [profile]);

  // Apply persisted theme choice
  const applyThemePreference = (nextTheme: "dark" | "light" | "system") => {
    try {
      localStorage.setItem(ADMIN_THEME_KEY, nextTheme);
      setTheme(nextTheme);
      const prefersLight =
        nextTheme === "light" ||
        (nextTheme === "system" &&
          typeof window !== "undefined" &&
          window.matchMedia?.("(prefers-color-scheme: light)").matches);
      document.documentElement.classList.toggle("theme-light", Boolean(prefersLight));
      showSaveResult("success", "تنظیمات با موفقیت ذخیره شد.");
    } catch {
      showSaveResult("error", "ذخیره تنظیمات نمایش با خطا مواجه شد. لطفاً دوباره تلاش کنید.");
    }
  };

  const applyDensityPreference = (nextDensity: "comfortable" | "compact") => {
    try {
      localStorage.setItem(ADMIN_DENSITY_KEY, nextDensity);
      setDensity(nextDensity);
      document.documentElement.dataset.adminDensity = nextDensity;
      showSaveResult("success", "تنظیمات با موفقیت ذخیره شد.");
    } catch {
      showSaveResult("error", "ذخیره تراکم چیدمان با خطا مواجه شد. لطفاً دوباره تلاش کنید.");
    }
  };

  // Load real login history on Security tab
  useEffect(() => {
    if (activeSection === "Security") {
      setIsLoadingHistory(true);
      adminApi
        .getLoginHistory()
        .then((res) => {
          if (res.success && Array.isArray(res.data)) {
            setLoginHistory(res.data.slice(0, 8));
          }
        })
        .catch(() => {})
        .finally(() => setIsLoadingHistory(false));
    }
  }, [activeSection]);

  const handlePhotoUpload = async (file: File) => {
    setPhotoError(null);
    if (!file.type.match(/^image\/(jpeg|jpg|png|webp)$/)) {
      setPhotoError("Only JPG, PNG, and WEBP formats are supported.");
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setPhotoError("Image size must be less than 2 MB.");
      return;
    }

    setIsPhotoUploading(true);
    setPhotoUploadProgress(25);

    const formData = new FormData();
    formData.append("avatar", file);

    try {
      setPhotoUploadProgress(65);
      const res = await adminApi.uploadAvatar(formData);
      setPhotoUploadProgress(100);

      if (res.success && res.data?.avatarUrl) {
        const uploadedUrl = res.data.avatarUrl;
        setProfilePic(uploadedUrl);
        onSaveProfile({
          ...profile,
          photo: uploadedUrl,
          avatarUrl: uploadedUrl
        });
        showSaveResult("success", "تنظیمات با موفقیت ذخیره شد.");
      } else {
        const errMsg = (res as any)?.error?.message || "Failed to upload photo. Please try again.";
        setPhotoError(errMsg);
        showSaveResult("error", errMsg);
      }
    } catch (err: any) {
      const errMsg = err?.message || "Failed to upload photo.";
      setPhotoError(errMsg);
      showSaveResult("error", errMsg);
    } finally {
      setIsPhotoUploading(false);
      setPhotoUploadProgress(0);
    }
  };

  const handleRemovePhoto = async () => {
    try {
      await adminApi.removeAvatar();
      setProfilePic("");
      onSaveProfile({
        ...profile,
        photo: null,
        avatarUrl: null
      });
      showCustomToast("Profile photo removed successfully.", "info");
    } catch (err: any) {
      showCustomToast(err?.message || "Failed to remove photo.", "warning");
    }
  };

  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingAccount) return;
    setAccountSaveError(null);
    const errors: Record<string, string> = {};

    if (!firstName.trim()) errors.firstName = "First name is required.";
    if (!lastName.trim()) errors.lastName = "Last name is required.";
    if (!username.trim()) errors.username = "Username is required.";
    if (!email.trim() || !/\S+@\S+\.\S+/.test(email)) errors.email = "Valid email address is required.";

    if (Object.keys(errors).length > 0) {
      setAccountErrors(errors);
      return;
    }

    setAccountErrors({});
    setIsSavingAccount(true);

    const fullName = `${firstName.trim()} ${lastName.trim()}`;
    const formattedPhone = phone.trim() ? `+98 ${phone.trim()}` : "";

    try {
      const res = await adminApi.updateProfile({
        name: fullName,
        username: username.trim(),
        email: email.trim().toLowerCase(),
        phone: formattedPhone
      });

      if (res.success) {
        onSaveProfile({
          ...profile,
          name: fullName,
          username: username.trim(),
          email: email.trim().toLowerCase(),
          phone: formattedPhone
        });
        showSaveResult("success", "تنظیمات با موفقیت ذخیره شد.");
      } else {
        const msg = (res as any)?.error?.message || "Failed to update account information.";
        setAccountSaveError(msg);
        showSaveResult("error", msg);
      }
    } catch (err: any) {
      const msg = err?.message || "Failed to update account information.";
      setAccountSaveError(msg);
      showSaveResult("error", msg);
    } finally {
      setIsSavingAccount(false);
    }
  };

  const handleSaveProfileMetadata = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingProfileData) return;
    setProfileSaveError(null);
    setIsSavingProfileData(true);

    try {
      const res = await adminApi.updateProfile({
        bio: bio.trim(),
        department: department.trim(),
        specialization: specialization.trim(),
        titlePrefix: titlePrefix.trim()
      });

      if (res.success) {
        onSaveProfile({
          ...profile,
          bio: bio.trim(),
          department: department.trim(),
          specialization: specialization.trim(),
          titlePrefix: titlePrefix.trim()
        });
        showSaveResult("success", "تنظیمات با موفقیت ذخیره شد.");
      } else {
        const msg = (res as any)?.error?.message || "Failed to update profile details.";
        setProfileSaveError(msg);
        showSaveResult("error", msg);
      }
    } catch (err: any) {
      const msg = err?.message || "Failed to update profile metadata.";
      setProfileSaveError(msg);
      showSaveResult("error", msg);
    } finally {
      setIsSavingProfileData(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isChangingPassword) return;
    setPasswordError(null);

    if (!currentPassword) {
      setPasswordError("Please enter your current password.");
      return;
    }
    if (!newPassword || newPassword.length < 6) {
      setPasswordError("New password must be at least 6 characters long.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("New password and confirmation do not match.");
      return;
    }

    setIsChangingPassword(true);
    try {
      const res = await adminApi.changePassword(currentPassword, newPassword);
      if (res.success) {
        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
        showSaveResult("success", "تنظیمات با موفقیت ذخیره شد.");
      } else {
        const msg = (res as any)?.error?.message || "Failed to update password. Please verify your current password.";
        setPasswordError(msg);
        showSaveResult("error", msg);
      }
    } catch (err: any) {
      const msg = err?.message || "Failed to update password. Please verify your current password.";
      setPasswordError(msg);
      showSaveResult("error", msg);
    } finally {
      setIsChangingPassword(false);
    }
  };

  const initials = `${firstName.slice(0, 1).toUpperCase() || "A"}${lastName.slice(0, 1).toUpperCase() || "D"}`;

  return (
    <div className="space-y-6 animate-fade-in pb-10 w-full font-sans text-left" dir="ltr">
      <SaveConfirmationToast toast={saveToast} onDismiss={() => setSaveToast(null)} />
      {/* Full-Width Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-white/[0.06]">
        <div className="space-y-1">
          <span className="text-[10px] text-indigo-400 font-bold uppercase tracking-wider block font-mono">
            System Administration
          </span>
          <h2 className="font-sans text-xl sm:text-2xl font-black text-white tracking-tight flex items-center gap-2.5">
            <Settings className="text-indigo-400" size={22} />
            <span>Administrator Settings</span>
          </h2>
          <p className="text-xs text-white/45 leading-relaxed">
            Configure your account identity, profile photo, interface appearance, password security, and session audit history.
          </p>
        </div>

        <div className="flex items-center gap-2.5 px-3.5 py-2 rounded-2xl bg-[#08080c] border border-white/[0.06] shrink-0">
          <div className="h-8 w-8 rounded-full bg-indigo-500/20 border border-indigo-500/30 flex items-center justify-center overflow-hidden shrink-0">
            {profilePic ? (
              <img src={profilePic} alt="Admin Avatar" className="h-full w-full object-cover" />
            ) : (
              <span className="text-[11px] font-black text-indigo-300">{initials}</span>
            )}
          </div>
          <div className="text-left">
            <p className="text-xs font-bold text-white leading-tight">{firstName} {lastName}</p>
            <p className="text-[10px] font-mono text-white/45">{email}</p>
          </div>
        </div>
      </div>

      {/* Horizontal Underline Section Navigation (Aligned with Academy Workspace Style) */}
      <div className="flex border-b border-white/[0.06] gap-6 text-xs overflow-x-auto scrollbar-none">
        {[
          { id: "Account" as const, label: "Account & Profile", icon: User },
          { id: "Appearance" as const, label: "Appearance & Interface", icon: Palette },
          { id: "Security" as const, label: "Security & Sessions", icon: Shield }
        ].map((tab) => {
          const isActive = activeSection === tab.id;
          const IconComp = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveSection(tab.id)}
              className={`pb-3 font-bold tracking-wide transition-all relative flex items-center gap-2 whitespace-nowrap cursor-pointer shrink-0 ${
                isActive ? "text-indigo-400" : "text-white/45 hover:text-white"
              }`}
            >
              <IconComp size={14} />
              <span>{tab.label}</span>
              {isActive && <div className="absolute bottom-0 left-0 right-0 h-[2px] bg-indigo-400" />}
            </button>
          );
        })}
      </div>

      {/* Section Body — Full Width Multi-Column Responsive Grids */}
      <AnimatePresence mode="wait">
        <motion.div
          key={activeSection}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.18 }}
          className="w-full"
        >
          {/* 1. ACCOUNT & PROFILE (Full-width 12-column responsive layout) */}
          {activeSection === "Account" && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start w-full">
              {/* Left Column (4 cols): Profile Photo & Directory Preview */}
              <div className="xl:col-span-4 space-y-6">
                <div className="bg-[#08080c] border border-white/[0.06] rounded-3xl p-6 space-y-5">
                  <div className="border-b border-white/[0.05] pb-3.5">
                    <h3 className="text-sm font-black text-white">Profile Photo</h3>
                    <p className="text-[11px] text-white/45 mt-0.5">Displayed in the admin header and directory cards.</p>
                  </div>

                  <div className="flex flex-col items-center gap-4">
                    <div className="relative">
                      <div className="h-24 w-24 rounded-full border-2 border-indigo-500/35 bg-indigo-500/10 flex items-center justify-center overflow-hidden shadow-xl">
                        {profilePic ? (
                          <img src={profilePic} alt="Administrator Avatar" className="h-full w-full object-cover" />
                        ) : (
                          <span className="text-2xl font-black text-indigo-300">{initials}</span>
                        )}
                      </div>
                      {profilePic && (
                        <button
                          type="button"
                          onClick={handleRemovePhoto}
                          title="Remove Photo"
                          className="absolute -bottom-1 -right-1 h-8 w-8 rounded-full bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center shadow-lg border-2 border-[#08080c] cursor-pointer transition-colors"
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>

                    {isPhotoUploading && (
                      <div className="w-full space-y-1">
                        <div className="h-1.5 w-full bg-white/[0.06] rounded-full overflow-hidden">
                          <div
                            className="h-full bg-indigo-500 transition-all duration-300"
                            style={{ width: `${photoUploadProgress}%` }}
                          />
                        </div>
                        <p className="text-[10px] font-mono text-indigo-300 text-center">Uploading photo...</p>
                      </div>
                    )}

                    <div
                      onDragOver={(e) => {
                        e.preventDefault();
                        setDragOver(true);
                      }}
                      onDragLeave={() => setDragOver(false)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setDragOver(false);
                        const file = e.dataTransfer.files?.[0];
                        if (file) handlePhotoUpload(file);
                      }}
                      onClick={() => {
                        const input = document.createElement("input");
                        input.type = "file";
                        input.accept = ".jpg,.jpeg,.png,.webp";
                        input.onchange = (e: any) => {
                          const file = e.target.files?.[0];
                          if (file) handlePhotoUpload(file);
                        };
                        input.click();
                      }}
                      className={`w-full border-2 border-dashed rounded-2xl p-5 transition-all cursor-pointer text-center space-y-1.5 select-none ${
                        dragOver
                          ? "border-indigo-500 bg-indigo-500/[0.06]"
                          : "border-white/10 hover:border-white/25 hover:bg-white/[0.02]"
                      }`}
                    >
                      <div className="h-9 w-9 rounded-full bg-white/[0.04] border border-white/10 flex items-center justify-center mx-auto text-white/65">
                        <Camera size={15} />
                      </div>
                      <p className="text-xs font-bold text-white/85">Click or drop photo here</p>
                      <p className="text-[10px] text-white/40 font-mono">JPG, PNG, WEBP &bull; Max 2 MB</p>
                    </div>

                    {photoError && (
                      <div className="w-full p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-300 text-[11px] flex items-center gap-2">
                        <AlertCircle size={13} className="shrink-0" />
                        <span>{photoError}</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Live Directory Preview Card */}
                <div className="bg-[#08080c] border border-white/[0.06] rounded-3xl p-6 space-y-3">
                  <span className="text-[10px] font-mono font-bold text-white/40 uppercase tracking-widest block">
                    Directory Card Preview
                  </span>
                  <div className="p-4 rounded-2xl bg-white/[0.02] border border-white/[0.05] flex items-start gap-3.5">
                    <div className="h-11 w-11 rounded-full border border-white/10 bg-indigo-500/15 flex items-center justify-center overflow-hidden shrink-0">
                      {profilePic ? (
                        <img src={profilePic} alt="Preview Avatar" className="h-full w-full object-cover" />
                      ) : (
                        <span className="text-xs font-bold text-indigo-300">{initials}</span>
                      )}
                    </div>
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-black text-white truncate">
                          {titlePrefix ? `${titlePrefix} ` : ""}{firstName} {lastName}
                        </span>
                        <span className="text-[9px] font-mono text-indigo-300 bg-indigo-500/15 px-2 py-0.5 rounded-full border border-indigo-500/25 font-bold uppercase">
                          {specialization || "Super Admin"}
                        </span>
                      </div>
                      <p className="text-[10px] font-mono text-white/45 truncate">
                        @{username.toLowerCase()} &bull; {department}
                      </p>
                      <p dir="auto" className="text-[11px] text-white/55 leading-relaxed line-clamp-3">
                        {bio || "No biography provided yet."}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Right Column (8 cols): Account Credentials + Profile Metadata */}
              <div className="xl:col-span-8 space-y-6">
                {/* Account Information Card */}
                <div className="bg-[#08080c] border border-white/[0.06] rounded-3xl p-6 sm:p-7 space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/[0.05] pb-4">
                    <div>
                      <h3 className="text-base font-black text-white">Account &amp; Contact Information</h3>
                      <p className="text-xs text-white/45 mt-0.5">Primary identity and contact details stored in the academy database.</p>
                    </div>
                    <span className="text-[10px] font-mono uppercase tracking-wider px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/25 self-start sm:self-center">
                      Verified Admin
                    </span>
                  </div>

                  {accountSaveError && (
                    <div className="p-3 rounded-2xl bg-rose-500/10 border border-rose-500/25 text-rose-300 text-xs flex items-center gap-2">
                      <AlertCircle size={14} className="shrink-0" />
                      <span>{accountSaveError}</span>
                    </div>
                  )}

                  <form onSubmit={handleSaveAccount} className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label className="text-[10px] text-white/50 font-bold uppercase tracking-wider block">First Name</label>
                        <input
                          type="text"
                          dir="auto"
                          value={firstName}
                          onChange={(e) => setFirstName(e.target.value)}
                          className="w-full bg-white/[0.02] hover:bg-white/[0.04] border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-white/30 focus:outline-none focus:border-indigo-500/60 transition-colors"
                          placeholder="First name"
                        />
                        {accountErrors.firstName && <p className="text-[10px] text-rose-400">{accountErrors.firstName}</p>}
                      </div>

                      <div className="space-y-1.5">
                        <label className="text-[10px] text-white/50 font-bold uppercase tracking-wider block">Last Name</label>
                        <input
                          type="text"
                          dir="auto"
                          value={lastName}
                          onChange={(e) => setLastName(e.target.value)}
                          className="w-full bg-white/[0.02] hover:bg-white/[0.04] border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-white/30 focus:outline-none focus:border-indigo-500/60 transition-colors"
                          placeholder="Last name"
                        />
                        {accountErrors.lastName && <p className="text-[10px] text-rose-400">{accountErrors.lastName}</p>}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div className="space-y-1.5">
                        <label className="text-[10px] text-white/50 font-bold uppercase tracking-wider block">Username</label>
                        <input
                          type="text"
                          value={username}
                          onChange={(e) => setUsername(e.target.value)}
                          className="w-full bg-white/[0.02] hover:bg-white/[0.04] border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-white font-mono placeholder-white/30 focus:outline-none focus:border-indigo-500/60 transition-colors"
                          placeholder="admin"
                        />
                        {accountErrors.username && <p className="text-[10px] text-rose-400">{accountErrors.username}</p>}
                      </div>

                      <div className="space-y-1.5">
                        <label className="text-[10px] text-white/50 font-bold uppercase tracking-wider block">Email Address</label>
                        <div className="relative">
                          <Mail size={13} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-white/35" />
                          <input
                            type="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            className="w-full bg-white/[0.02] hover:bg-white/[0.04] border border-white/10 rounded-xl pl-9 pr-3.5 py-2.5 text-xs text-white font-mono placeholder-white/30 focus:outline-none focus:border-indigo-500/60 transition-colors"
                            placeholder="admin@roozzero.info"
                          />
                        </div>
                        {accountErrors.email && <p className="text-[10px] text-rose-400">{accountErrors.email}</p>}
                      </div>

                      <div className="space-y-1.5">
                        <label className="text-[10px] text-white/50 font-bold uppercase tracking-wider block">Phone Number</label>
                        <div className="relative flex items-center">
                          <Phone size={13} className="absolute left-3.5 text-white/35 pointer-events-none" />
                          <span className="absolute left-8 text-[11px] font-mono text-white/45 pointer-events-none">+98</span>
                          <input
                            type="tel"
                            value={phone}
                            onChange={(e) => setPhone(e.target.value)}
                            className="w-full bg-white/[0.02] hover:bg-white/[0.04] border border-white/10 rounded-xl pl-16 pr-3.5 py-2.5 text-xs text-white font-mono placeholder-white/30 focus:outline-none focus:border-indigo-500/60 transition-colors"
                            placeholder="912 000 0000"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-white/[0.05] flex justify-end">
                      <button
                        type="submit"
                        disabled={isSavingAccount}
                        className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition-all shadow-lg shadow-indigo-600/20 disabled:opacity-50 cursor-pointer"
                      >
                        <Save size={14} />
                        <span>{isSavingAccount ? "Saving..." : "Save Account Changes"}</span>
                      </button>
                    </div>
                  </form>
                </div>

                {/* Profile Metadata Card */}
                <div className="bg-[#08080c] border border-white/[0.06] rounded-3xl p-6 sm:p-7 space-y-5">
                  <div className="border-b border-white/[0.05] pb-4">
                    <h3 className="text-base font-black text-white">Administrative Profile Details</h3>
                    <p className="text-xs text-white/45 mt-0.5">Department, role designation, and public biography.</p>
                  </div>

                  {profileSaveError && (
                    <div className="p-3 rounded-2xl bg-rose-500/10 border border-rose-500/25 text-rose-300 text-xs flex items-center gap-2">
                      <AlertCircle size={14} className="shrink-0" />
                      <span>{profileSaveError}</span>
                    </div>
                  )}

                  <form onSubmit={handleSaveProfileMetadata} className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div className="space-y-1.5">
                        <label className="text-[10px] text-white/50 font-bold uppercase tracking-wider block">Title Prefix</label>
                        <input
                          type="text"
                          value={titlePrefix}
                          onChange={(e) => setTitlePrefix(e.target.value)}
                          className="w-full bg-white/[0.02] hover:bg-white/[0.04] border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-white/30 focus:outline-none focus:border-indigo-500/60"
                          placeholder="Mr. / Ms. / Dr."
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label className="text-[10px] text-white/50 font-bold uppercase tracking-wider block">Department</label>
                        <input
                          type="text"
                          dir="auto"
                          value={department}
                          onChange={(e) => setDepartment(e.target.value)}
                          className="w-full bg-white/[0.02] hover:bg-white/[0.04] border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-white/30 focus:outline-none focus:border-indigo-500/60"
                          placeholder="LMS Administration"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label className="text-[10px] text-white/50 font-bold uppercase tracking-wider block">Specialization</label>
                        <input
                          type="text"
                          dir="auto"
                          value={specialization}
                          onChange={(e) => setSpecialization(e.target.value)}
                          className="w-full bg-white/[0.02] hover:bg-white/[0.04] border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-white/30 focus:outline-none focus:border-indigo-500/60"
                          placeholder="Super Admin"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex justify-between items-center">
                        <label className="text-[10px] text-white/50 font-bold uppercase tracking-wider block">
                          Biography &amp; Notes
                        </label>
                        <span className={`text-[10px] font-mono font-bold ${bio.length >= 300 ? "text-rose-400" : "text-white/40"}`}>
                          {bio.length} / 300
                        </span>
                      </div>
                      <textarea
                        ref={bioTextareaRef}
                        rows={3}
                        dir="auto"
                        maxLength={300}
                        value={bio}
                        onChange={(e) => setBio(e.target.value)}
                        placeholder="Brief administrative profile overview..."
                        className="w-full bg-white/[0.02] hover:bg-white/[0.04] border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-white/30 focus:outline-none focus:border-indigo-500/60 resize-none"
                      />
                    </div>

                    <div className="pt-3 border-t border-white/[0.05] flex justify-end">
                      <button
                        type="submit"
                        disabled={isSavingProfileData}
                        className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition-all shadow-lg shadow-indigo-600/20 disabled:opacity-50 cursor-pointer"
                      >
                        <Save size={14} />
                        <span>{isSavingProfileData ? "Saving..." : "Save Profile Details"}</span>
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            </div>
          )}

          {/* 2. APPEARANCE & INTERFACE (Full-width 12-column responsive layout) */}
          {activeSection === "Appearance" && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start w-full">
              <div className="lg:col-span-7 bg-[#08080c] border border-white/[0.06] rounded-3xl p-6 sm:p-7 space-y-6">
                <div className="border-b border-white/[0.05] pb-4">
                  <h3 className="text-base font-black text-white">Theme Mode</h3>
                  <p className="text-xs text-white/45 mt-0.5">Choose your preferred color theme for this browser session.</p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  {[
                    { id: "dark" as const, label: "Dark Mode", desc: "High-contrast academy dark theme", icon: Moon },
                    { id: "light" as const, label: "Light Mode", desc: "Bright daylight surface palette", icon: Sun },
                    { id: "system" as const, label: "System Sync", desc: "Follows OS display preference", icon: Monitor }
                  ].map((item) => {
                    const isSel = theme === item.id;
                    const Icon = item.icon;
                    return (
                      <button
                        type="button"
                        key={item.id}
                        onClick={() => applyThemePreference(item.id)}
                        className={`p-4 rounded-2xl border text-left transition-all cursor-pointer space-y-2 ${
                          isSel
                            ? "bg-indigo-600/15 border-indigo-500/60 text-white shadow-lg shadow-indigo-600/10"
                            : "bg-white/[0.02] hover:bg-white/[0.04] border-white/[0.06] text-white/60 hover:text-white"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <Icon size={17} className={isSel ? "text-indigo-400" : "text-white/50"} />
                          {isSel && <CheckCircle2 size={14} className="text-indigo-400" />}
                        </div>
                        <div>
                          <p className="text-xs font-bold text-white">{item.label}</p>
                          <p className="text-[10px] text-white/45 mt-0.5 leading-snug">{item.desc}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="lg:col-span-5 bg-[#08080c] border border-white/[0.06] rounded-3xl p-6 sm:p-7 space-y-5">
                <div className="border-b border-white/[0.05] pb-4">
                  <h3 className="text-base font-black text-white flex items-center gap-2">
                    <Sliders size={16} className="text-indigo-400" />
                    <span>Layout Density</span>
                  </h3>
                  <p className="text-xs text-white/45 mt-0.5">Saved locally for your browser workspace.</p>
                </div>

                <div className="space-y-3">
                  {[
                    {
                      id: "comfortable" as const,
                      label: "Comfortable",
                      desc: "Balanced card padding and relaxed vertical spacing."
                    },
                    {
                      id: "compact" as const,
                      label: "Compact",
                      desc: "Tighter rows for scanning dense tables and rosters."
                    }
                  ].map((d) => {
                    const isSel = density === d.id;
                    return (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => applyDensityPreference(d.id)}
                        className={`w-full p-4 rounded-2xl border text-left transition-all cursor-pointer flex items-center justify-between gap-3 ${
                          isSel
                            ? "bg-indigo-600/15 border-indigo-500/50 text-white"
                            : "bg-white/[0.02] hover:bg-white/[0.04] border-white/[0.06] text-white/60 hover:text-white"
                        }`}
                      >
                        <div>
                          <p className="text-xs font-bold text-white">{d.label}</p>
                          <p className="text-[11px] text-white/45 mt-0.5">{d.desc}</p>
                        </div>
                        {isSel && <CheckCircle2 size={15} className="text-indigo-400 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* 3. SECURITY & SESSIONS (Full-width 12-column responsive layout) */}
          {activeSection === "Security" && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start w-full">
              {/* Left 6 cols: Password Update */}
              <div className="xl:col-span-6 bg-[#08080c] border border-white/[0.06] rounded-3xl p-6 sm:p-7 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/[0.05] pb-4">
                  <div>
                    <h3 className="text-base font-black text-white flex items-center gap-2">
                      <Lock size={16} className="text-indigo-400" />
                      <span>Change Administrator Password</span>
                    </h3>
                    <p className="text-xs text-white/45 mt-0.5">Verify your current password before setting a new one.</p>
                  </div>
                  <span className="text-[10px] font-mono uppercase tracking-wider px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/25 self-start sm:self-center">
                    Bcrypt Secured
                  </span>
                </div>

                {passwordError && (
                  <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/25 text-rose-300 text-xs flex items-center gap-2">
                    <AlertCircle size={15} className="shrink-0" />
                    <span>{passwordError}</span>
                  </div>
                )}

                <form onSubmit={handleChangePassword} className="space-y-4">
                  <div className="space-y-1.5">
                    <label className="text-[10px] text-white/50 font-bold uppercase tracking-wider block">Current Password</label>
                    <div className="relative">
                      <input
                        type={showCurrentPassword ? "text" : "password"}
                        required
                        value={currentPassword}
                        onChange={(e) => setCurrentPassword(e.target.value)}
                        className="w-full bg-white/[0.02] hover:bg-white/[0.04] border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-white/30 focus:outline-none focus:border-indigo-500/60 pr-10 font-mono"
                        placeholder="••••••••"
                      />
                      <button
                        type="button"
                        onClick={() => setShowCurrentPassword(!showCurrentPassword)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-white/35 hover:text-white cursor-pointer"
                      >
                        {showCurrentPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-[10px] text-white/50 font-bold uppercase tracking-wider block">New Password</label>
                      <div className="relative">
                        <input
                          type={showNewPassword ? "text" : "password"}
                          required
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          className="w-full bg-white/[0.02] hover:bg-white/[0.04] border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-white/30 focus:outline-none focus:border-indigo-500/60 pr-10 font-mono"
                          placeholder="••••••••"
                        />
                        <button
                          type="button"
                          onClick={() => setShowNewPassword(!showNewPassword)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-white/35 hover:text-white cursor-pointer"
                        >
                          {showNewPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[10px] text-white/50 font-bold uppercase tracking-wider block">Confirm New Password</label>
                      <div className="relative">
                        <input
                          type={showConfirmPassword ? "text" : "password"}
                          required
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          className="w-full bg-white/[0.02] hover:bg-white/[0.04] border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-white/30 focus:outline-none focus:border-indigo-500/60 pr-10 font-mono"
                          placeholder="••••••••"
                        />
                        <button
                          type="button"
                          onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-white/35 hover:text-white cursor-pointer"
                        >
                          {showConfirmPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-white/[0.05] flex justify-end">
                    <button
                      type="submit"
                      disabled={isChangingPassword}
                      className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition-all shadow-lg shadow-indigo-600/20 disabled:opacity-50 cursor-pointer"
                    >
                      <Key size={14} />
                      <span>{isChangingPassword ? "Updating Password..." : "Update Password"}</span>
                    </button>
                  </div>
                </form>
              </div>

              {/* Right 6 cols: Recent Administrative Access History */}
              <div className="xl:col-span-6 bg-[#08080c] border border-white/[0.06] rounded-3xl p-6 sm:p-7 space-y-5">
                <div className="flex items-center justify-between gap-2 border-b border-white/[0.05] pb-4">
                  <div>
                    <h3 className="text-base font-black text-white flex items-center gap-2">
                      <Clock size={16} className="text-indigo-400" />
                      <span>Recent Access Sessions</span>
                    </h3>
                    <p className="text-xs text-white/45 mt-0.5">Recorded sign-in events from the academy audit log.</p>
                  </div>
                </div>

                {isLoadingHistory ? (
                  <div className="p-8 text-center text-white/40 text-xs font-mono">Loading access history...</div>
                ) : loginHistory.length === 0 ? (
                  <div className="p-8 text-center rounded-2xl bg-white/[0.01] border border-dashed border-white/10 text-xs text-white/40">
                    No previous administrative sign-in events recorded yet.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {loginHistory.map((item, idx) => (
                      <div
                        key={idx}
                        className="p-3.5 rounded-2xl bg-white/[0.02] border border-white/[0.05] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className={`h-2 w-2 rounded-full shrink-0 ${
                              item.status === "Success" || !item.status ? "bg-emerald-400" : "bg-rose-400"
                            }`}
                          />
                          <div className="min-w-0">
                            <p className="text-white font-semibold truncate">{item.user_agent || "Web Browser Session"}</p>
                            {item.ip_address && (
                              <p className="text-[10px] font-mono text-white/40">{item.ip_address}</p>
                            )}
                          </div>
                        </div>
                        <span className="text-[10px] font-mono text-white/45 shrink-0">
                          {item.created_at ? new Date(item.created_at).toLocaleString() : ""}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
