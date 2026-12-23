import type { InputHTMLAttributes, ReactNode } from 'react';

import './textfield.css';

export interface TextFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: ReactNode;
  error?: ReactNode;
}

/** Labeled input with the token border and focus ring. */
export function TextField({ label, error, id, className, ...rest }: TextFieldProps) {
  const inputId = id ?? rest.name;
  return (
    <div className={['textfield', className].filter(Boolean).join(' ')}>
      <label className="textfield__label" htmlFor={inputId}>
        {label}
      </label>
      <input
        id={inputId}
        className="textfield__input"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${inputId}-error` : undefined}
        {...rest}
      />
      {error ? (
        <p className="textfield__error" id={`${inputId}-error`} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
