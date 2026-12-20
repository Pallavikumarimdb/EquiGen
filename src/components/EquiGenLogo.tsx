import React from "react";

interface EquiGenLogoProps {
  className?: string;
  size?: number;
}

export function EquiGenLogo({ className = "w-8 h-8 rounded-lg", size }: EquiGenLogoProps) {
  return (
    <img
      src="/equigen-logo.png"
      alt="EquiGen"
      width={size}
      height={size}
      className={`object-cover select-none ${className}`}
    />
  );
}
