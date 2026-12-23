import type { ButtonHTMLAttributes, ReactNode } from 'react';

import './button.css';

export type ButtonVariant = 'primary' | 'secondary' | 'subtle' | 'danger';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  children: ReactNode;
}

/** Primitive button over the sketch's `.ed-type` / primary styles. */
export function Button({ variant = 'secondary', className, children, ...rest }: ButtonProps) {
  const cls = ['btn', `btn--${variant}`, className].filter(Boolean).join(' ');
  return (
    <button type="button" className={cls} {...rest}>
      {children}
    </button>
  );
}
