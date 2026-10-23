/**
 * Button Component — Design System
 * Consistent across all interactions
 * Variants: primary, secondary, danger, ghost
 */

import React from 'react';
import { TOKENS, SEMANTIC_COLORS } from '@/lib/design-system/tokens';

type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost';
type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: React.ReactNode;
  fullWidth?: boolean;
}

const VARIANT_STYLES: Record<ButtonVariant, string> = {
  primary: `
    bg-[${TOKENS.colors.primary}] text-white
    hover:bg-[${TOKENS.colors.primary_dark}]
    disabled:opacity-60 disabled:cursor-not-allowed
  `,
  secondary: `
    bg-transparent border border-[${TOKENS.colors.line}] text-[${TOKENS.colors.fg}]
    hover:bg-[${TOKENS.colors.neutral[100]}]
    dark:hover:bg-[${TOKENS.colors.neutral[800]}]
    disabled:opacity-60 disabled:cursor-not-allowed
  `,
  danger: `
    bg-[${SEMANTIC_COLORS.error}] text-white
    hover:bg-[${TOKENS.colors.error_dark}]
    disabled:opacity-60 disabled:cursor-not-allowed
  `,
  ghost: `
    bg-transparent text-[${TOKENS.colors.primary}]
    hover:bg-[${TOKENS.colors.primary_light}]
    dark:text-[${TOKENS.colors.primary}]
    dark:hover:bg-[${TOKENS.colors.neutral[800]}]
    disabled:opacity-60 disabled:cursor-not-allowed
  `,
};

const SIZE_STYLES: Record<ButtonSize, string> = {
  sm: `px-3 py-1.5 text-sm rounded-[${TOKENS.radius.md}]`,
  md: `px-4 py-2.5 text-base rounded-[${TOKENS.radius.lg}]`,
  lg: `px-6 py-3 text-base rounded-[${TOKENS.radius.lg}]`,
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({
    variant = 'primary',
    size = 'md',
    loading = false,
    icon,
    fullWidth = false,
    className = '',
    children,
    disabled,
    ...props
  }, ref) => {
    const variantClasses = VARIANT_STYLES[variant];
    const sizeClasses = SIZE_STYLES[size];

    return (
      <button
        ref={ref}
        disabled={disabled || loading}
        className={`
          font-semibold transition-colors duration-200
          focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[${TOKENS.colors.primary}]
          ${variantClasses}
          ${sizeClasses}
          ${fullWidth ? 'w-full' : ''}
          ${className}
        `}
        {...props}
      >
        <span className="flex items-center justify-center gap-2">
          {loading && <span className="inline-block animate-spin">⟳</span>}
          {icon && !loading && icon}
          {children}
        </span>
      </button>
    );
  }
);

Button.displayName = 'Button';
