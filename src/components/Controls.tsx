import { useEffect, useRef, type ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

export function SliderRow({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
  format,
  disabled,
  testId,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
  format?: (v: number) => string;
  disabled?: boolean;
  testId?: string;
}) {
  return (
    <label className={`slider-row${disabled ? ' is-disabled' : ''}`}>
      <span className="slider-label">{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
        data-testid={testId}
      />
      <output className="slider-value">{format ? format(value) : value}</output>
    </label>
  );
}

/**
 * 押し続けると連続で実行されるボタン（微調整用）。
 * 1回タップで1回だけ実行。長押しで連続実行。
 */
export function RepeatButton({
  onStep,
  disabled,
  label,
  icon,
  text,
  className = '',
  testId,
}: {
  onStep: () => void;
  disabled?: boolean;
  label: string;
  icon?: IconName;
  text?: string;
  className?: string;
  testId?: string;
}) {
  const timer = useRef<number | null>(null);
  const stepRef = useRef(onStep);
  stepRef.current = onStep;
  const stop = () => {
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
  };
  useEffect(() => stop, []);
  useEffect(() => {
    if (disabled) stop();
  }, [disabled]);
  const startRepeat = () => {
    stop();
    let delay = 400;
    const tick = () => {
      stepRef.current();
      delay = Math.max(40, delay * 0.75);
      timer.current = window.setTimeout(tick, delay);
    };
    timer.current = window.setTimeout(tick, delay);
  };
  return (
    <button
      type="button"
      className={`btn ${className}`}
      disabled={disabled}
      aria-label={label}
      title={label}
      data-testid={testId}
      onPointerDown={(e) => {
        if (disabled || e.button !== 0) return;
        startRepeat();
      }}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onClick={() => {
        if (!disabled) onStep();
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {icon && <Icon name={icon} size={20} />}
      {text && <span>{text}</span>}
    </button>
  );
}

export function Btn({
  onClick,
  icon,
  children,
  active,
  disabled,
  className = '',
  label,
  testId,
}: {
  onClick: () => void;
  icon?: IconName;
  children?: ReactNode;
  active?: boolean;
  disabled?: boolean;
  className?: string;
  label?: string;
  testId?: string;
}) {
  return (
    <button
      type="button"
      className={`btn${active ? ' is-active' : ''} ${className}`}
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active === undefined ? undefined : active}
      aria-label={label}
      data-testid={testId}
    >
      {icon && <Icon name={icon} size={20} />}
      {children && <span>{children}</span>}
    </button>
  );
}

export function Switch({
  label,
  checked,
  onChange,
  disabled,
  testId,
}: {
  label: ReactNode;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  testId?: string;
}) {
  return (
    <label className={`switch-row${disabled ? ' is-disabled' : ''}`}>
      <span>{label}</span>
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        data-testid={testId}
      />
      <span className="switch-track" aria-hidden="true" />
    </label>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  disabled,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          className={value === o.value ? 'is-active' : ''}
          onClick={() => onChange(o.value)}
          disabled={disabled}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Note({ children, tone = 'info' }: { children: ReactNode; tone?: 'info' | 'warn' }) {
  return <p className={`note note-${tone}`}>{children}</p>;
}

export function Sheet({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sheet-header">
          <h2>{title}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="閉じる">
            <Icon name="close" />
          </button>
        </div>
        <div className="sheet-body">{children}</div>
      </div>
    </div>
  );
}
