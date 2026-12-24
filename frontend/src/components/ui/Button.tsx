import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react';

import './button.css';

export type ButtonVariant = 'primary' | 'secondary' | 'subtle' | 'danger';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  children: ReactNode;
  /** React 19 passes `ref` as a prop: lets a caller restore focus to the button. */
  ref?: Ref<HTMLButtonElement>;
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
