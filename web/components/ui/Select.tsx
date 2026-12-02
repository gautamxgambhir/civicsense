'use client';

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { cn } from '@/lib/format';

export interface SelectOption<V extends string = string> {
  value: V;
  label: string;
  /** Optional leading visual (icon or status dot) */
  icon?: React.ReactNode;
  /** Muted secondary text shown on the right in the list */
  hint?: string;
}

interface SelectProps<V extends string> {
  value: V;
  onChange: (value: V) => void;
  options: SelectOption<V>[];
  /** Accessible name when there is no visible <label htmlFor={id}> */
  ariaLabel?: string;
  id?: string;
  placeholder?: string;
  disabled?: boolean;
  size?: 'sm' | 'md';
  className?: string;
  /** Width of the open list; defaults to the trigger's width (never narrower) */
  menuWidth?: number;
}

/** Status filter options with the same colour dots as the map legend. */
const STATUS_DOT: Record<string, string> = { open: '#60A5FA', in_progress: '#FBBF24', resolved: '#34D399', closed: '#6B7280' };
export function statusFilterOptions(filters: { value: string; label: string }[]): SelectOption[] {
  return filters.map((f) => ({
    value: f.value,
    label: f.label,
    icon: f.value ? <span className="w-2 h-2 rounded-full" style={{ background: STATUS_DOT[f.value] ?? '#9CA3AF' }} aria-hidden /> : undefined,
  }));
}

/**
 * Themed replacement for the native <select>: a button that opens a listbox.
 * Keyboard: ↑/↓ move · Home/End · Enter/Space choose · Esc close · type to jump.
 */
export function Select<V extends string>({
  value, onChange, options, ariaLabel, id, placeholder = 'Choose…', disabled, size = 'md', className, menuWidth,
}: SelectProps<V>) {
  const autoId = useId();
  const buttonId = id ?? `sel-${autoId}`;
  const listId = `${buttonId}-list`;
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [dropUp, setDropUp] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const typed = useRef({ text: '', at: 0 });

  const selectedIndex = options.findIndex((o) => o.value === value);
  const selected = selectedIndex >= 0 ? options[selectedIndex] : null;

  const openList = useCallback(() => {
    if (disabled || options.length === 0) return;
    setActive(selectedIndex >= 0 ? selectedIndex : 0);
    setOpen(true);
  }, [disabled, options.length, selectedIndex]);

  const close = useCallback((refocus = true) => {
    setOpen(false);
    if (refocus) buttonRef.current?.focus();
  }, []);

  const choose = useCallback((i: number) => {
    const opt = options[i];
    if (!opt) return;
    if (opt.value !== value) onChange(opt.value);
    close();
  }, [options, value, onChange, close]);

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!rootRef.current?.contains(e.target as Node)) close(false); };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open, close]);

  // Open upwards when there is no room below
  useLayoutEffect(() => {
    if (!open || !buttonRef.current) return;
    const r = buttonRef.current.getBoundingClientRect();
    const needed = Math.min(300, options.length * 36 + 12);
    setDropUp(window.innerHeight - r.bottom < needed && r.top > window.innerHeight - r.bottom);
  }, [open, options.length]);

  // Keep the active option in view
  useEffect(() => {
    if (!open) return;
    const el = listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [open, active]);

  function onKeyDown(e: React.KeyboardEvent) {
    if (disabled) return;
    if (!open) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) { e.preventDefault(); openList(); }
      return;
    }
    switch (e.key) {
      case 'ArrowDown': e.preventDefault(); setActive((i) => Math.min(options.length - 1, i + 1)); break;
      case 'ArrowUp': e.preventDefault(); setActive((i) => Math.max(0, i - 1)); break;
      case 'Home': e.preventDefault(); setActive(0); break;
      case 'End': e.preventDefault(); setActive(options.length - 1); break;
      case 'Enter': case ' ': e.preventDefault(); choose(active); break;
      case 'Escape': e.preventDefault(); close(); break;
      case 'Tab': close(false); break;
      default:
        if (e.key.length === 1 && /\S/.test(e.key)) {
          const now = Date.now();
          typed.current = { text: (now - typed.current.at < 700 ? typed.current.text : '') + e.key.toLowerCase(), at: now };
          const hit = options.findIndex((o) => o.label.toLowerCase().startsWith(typed.current.text));
          if (hit >= 0) setActive(hit);
        }
    }
  }

  // Small selects are filters and sit beside pill chips, so they are pills too; form selects match inputs.
  const h = size === 'sm' ? 'h-9 text-[14px] rounded-full pl-4 pr-3 font-medium' : 'h-10 text-sm rounded-md pl-3.5 pr-3';

  return (
    <div ref={rootRef} className={cn('relative inline-block w-full', className)} onKeyDown={onKeyDown}>
      <button
        ref={buttonRef}
        id={buttonId}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={ariaLabel}
        aria-activedescendant={open ? `${listId}-${active}` : undefined}
        onClick={() => (open ? close() : openList())}
        className={cn(
          'w-full flex items-center gap-2 border bg-base-800 text-left text-text-primary transition-colors',
          'border-border-default hover:border-border-strong focus:outline-none focus-visible:border-civic-400 focus-visible:ring-2 focus-visible:ring-civic-400/20',
          open && 'border-civic-400 ring-2 ring-civic-400/20',
          'disabled:opacity-50 disabled:cursor-not-allowed',
          h,
        )}
      >
        {selected?.icon && <span className="flex-shrink-0 flex items-center">{selected.icon}</span>}
        <span className={cn('flex-1 truncate', !selected && 'text-text-muted')}>{selected?.label ?? placeholder}</span>
        <ChevronDown className={cn('w-4 h-4 flex-shrink-0 text-text-muted transition-transform', open && 'rotate-180')} aria-hidden />
      </button>

      {open && (
        <ul
          ref={listRef}
          id={listId}
          role="listbox"
          aria-labelledby={buttonId}
          tabIndex={-1}
          style={{ minWidth: '100%', width: menuWidth }}
          className={cn(
            // above Leaflet's panes and controls (up to z 1000)
            'absolute z-[1100] left-0 max-h-[320px] overflow-auto p-1.5 rounded-lg border border-border-default bg-base-800 shadow-pop',
            dropUp ? 'bottom-full mb-1.5' : 'top-full mt-1.5',
          )}
        >
          {options.map((o, i) => {
            const isSelected = o.value === value;
            return (
              <li
                key={o.value || `opt-${i}`}
                id={`${listId}-${i}`}
                data-index={i}
                role="option"
                aria-selected={isSelected}
                onMouseEnter={() => setActive(i)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(i)}
                className={cn(
                  'flex items-center gap-2.5 px-3 h-10 rounded-md cursor-pointer select-none text-sm whitespace-nowrap',
                  i === active ? 'bg-base-750 text-text-primary' : 'text-text-secondary',
                  isSelected && 'font-medium text-text-primary',
                )}
              >
                {o.icon && <span className="flex-shrink-0 flex items-center">{o.icon}</span>}
                <span className="flex-1 truncate">{o.label}</span>
                {o.hint && <span className="text-xs text-text-muted">{o.hint}</span>}
                <Check className={cn('w-4 h-4 flex-shrink-0 text-civic-400', !isSelected && 'invisible')} aria-hidden />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
