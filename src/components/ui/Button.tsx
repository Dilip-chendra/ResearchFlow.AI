import React from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '../../lib/cn';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'obsidian';
  size?: 'sm' | 'md' | 'lg';
  isLoading?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}

export const Button: React.FC<ButtonProps> = ({
  children,
  className,
  variant = 'primary',
  size = 'md',
  isLoading = false,
  leftIcon,
  rightIcon,
  disabled,
  type = 'button',
  ...rest
}) => {
  const variants: Record<NonNullable<ButtonProps['variant']>, string> = {
    primary: 'bg-[#0B5D4B] hover:bg-[#084739] text-white border border-transparent shadow-2xs',
    secondary: 'bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#111210] border border-[#E2E8F0]',
    outline: 'bg-white hover:bg-[#F6F4EF] text-[#111210] border border-[#CBD5E1]',
    ghost: 'bg-transparent hover:bg-[#F1F5F9] text-[#475569] hover:text-[#111210] border border-transparent',
    danger: 'bg-[#FEF2F2] hover:bg-[#FEE2E2] text-[#B91C1C] border border-[#FECACA]',
    obsidian: 'bg-[#111210] hover:bg-[#1E201D] text-white border border-[#27272A]',
  };

  const sizes: Record<NonNullable<ButtonProps['size']>, string> = {
    sm: 'h-8 px-3 text-xs rounded-md gap-1.5',
    md: 'h-9 px-4 text-[13px] rounded-lg gap-2',
    lg: 'h-11 px-5 text-sm rounded-lg gap-2',
  };

  return (
    <button
      type={type}
      disabled={disabled || isLoading}
      className={cn(
        'inline-flex items-center justify-center font-semibold transition-transform duration-150 ease-out active:scale-[0.97] disabled:opacity-50 disabled:pointer-events-none cursor-pointer whitespace-nowrap select-none',
        variants[variant],
        sizes[size],
        className
      )}
      {...rest}
    >
      {isLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> : leftIcon}
      <span>{children}</span>
      {!isLoading && rightIcon}
    </button>
  );
};
