import React, { useState, useEffect } from "react";
import { BookOpen } from "lucide-react";

interface CourseCoverImageProps {
  src?: string | null;
  alt: string;
  heightClass?: string;
  roundedClass?: string;
  className?: string;
  imgClassName?: string;
  paddingClass?: string;
  children?: React.ReactNode;
}

/**
 * Consistent, cross-browser course cover image container.
 * Uses an explicit height frame with an absolute-positioned flex wrapper so
 * `object-contain object-center` never collapses into a top strip or crops artwork.
 */
export const CourseCoverImage: React.FC<CourseCoverImageProps> = ({
  src,
  alt,
  heightClass = "h-48 sm:h-52",
  roundedClass = "rounded-2xl",
  className = "",
  imgClassName = "",
  paddingClass = "p-2",
  children
}) => {
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setHasError(false);
  }, [src]);

  const showImage = Boolean(src && src.trim() && !hasError);

  return (
    <div
      className={`relative w-full ${heightClass} ${roundedClass} bg-[#0d0d14] border border-white/5 overflow-hidden shrink-0 ${className}`}
    >
      <div className={`absolute inset-0 flex items-center justify-center ${paddingClass}`}>
        {showImage ? (
          <img
            src={src!}
            alt={alt}
            referrerPolicy="no-referrer"
            onError={() => setHasError(true)}
            className={`w-full h-full object-contain object-center select-none ${imgClassName}`}
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#0f101a] to-[#06060b] text-white/20 rounded-xl">
            <BookOpen size={36} className="stroke-[1.25]" />
          </div>
        )}
      </div>
      {children}
    </div>
  );
};

export default CourseCoverImage;
