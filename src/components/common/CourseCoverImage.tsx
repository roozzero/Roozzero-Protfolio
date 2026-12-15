import React, { useState, useEffect } from "react";
import { BookOpen } from "lucide-react";

interface CourseCoverImageProps {
  src?: string | null;
  alt: string;
  aspectClass?: string;
  heightClass?: string;
  roundedClass?: string;
  className?: string;
  imgClassName?: string;
  paddingClass?: string;
  children?: React.ReactNode;
}

/**
 * Consistent, cross-browser course cover image container.
 * Uses an explicit aspect-ratio frame (default 16:10) with a subtle blurred ambient fill
 * behind a full-frame centered `object-contain object-center` foreground image so every
 * aspect ratio (landscape, portrait, square, wide banner) renders centered, uncropped,
 * unstretched, and visually balanced without collapsing into a narrow top strip.
 */
export const CourseCoverImage: React.FC<CourseCoverImageProps> = ({
  src,
  alt,
  aspectClass = "aspect-[16/10]",
  heightClass = "",
  roundedClass = "rounded-2xl",
  className = "",
  imgClassName = "",
  paddingClass = "",
  children
}) => {
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setHasError(false);
  }, [src]);

  const showImage = Boolean(src && src.trim() && !hasError);
  const sizingClass = heightClass ? heightClass : aspectClass;

  return (
    <div
      data-course-cover-frame="true"
      className={`relative w-full ${sizingClass} ${roundedClass} bg-[#090a12] border border-white/[0.06] overflow-hidden shrink-0 ${className}`}
    >
      {showImage ? (
        <>
          {/* Subtle ambient color fill prevents stark empty dark voids on portrait/square/wide banners */}
          <img
            src={src!}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            className="absolute inset-0 z-0 block w-full h-full object-cover object-center scale-110 blur-2xl opacity-35 saturate-125 pointer-events-none select-none"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 z-0 bg-[#07080f]/45 pointer-events-none"
          />

          {/* Primary uncropped, centered course artwork */}
          <div
            className={`absolute inset-0 z-[1] flex items-center justify-center overflow-hidden ${paddingClass}`}
          >
            <img
              data-course-cover-img="true"
              src={src!}
              alt={alt}
              referrerPolicy="no-referrer"
              onError={() => setHasError(true)}
              className={`block w-full h-full object-contain object-center select-none ${imgClassName}`}
            />
          </div>
        </>
      ) : (
        <div className="absolute inset-0 z-[1] flex items-center justify-center bg-gradient-to-br from-[#0f101a] to-[#06060b] text-white/20">
          <BookOpen size={36} className="stroke-[1.25]" />
        </div>
      )}

      {children}
    </div>
  );
};

export default CourseCoverImage;
