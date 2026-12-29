/**
 * Outlined "YYYY-MM-DD" date box with its own calendar, like Search Console's.
 * (The browser's date input can't be styled and shows the system's date format.)
 */
import { useState } from 'react';
import { Box, Flex, IconButton, Popover, Typography } from '@strapi/design-system';
import { Calendar, ChevronLeft, ChevronRight } from '@strapi/icons';

const BLUE = '#0b57d0';

const toIso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** True for a real calendar date written as YYYY-MM-DD. */
export const isIsoDate = (value: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) && toIso(new Date(`${value}T00:00:00`)) === value;

const monthStart = (iso: string) => {
  const d = new Date(`${iso}T00:00:00`);
  return new Date(d.getFullYear(), d.getMonth(), 1);
};

const MonthGrid = ({
  value,
  min,
  max,
  onPick,
}: {
  value: string;
  min: string;
  max: string;
  onPick: (value: string) => void;
}) => {
  const [month, setMonth] = useState(() => monthStart(isIsoDate(value) ? value : max));
  const year = month.getFullYear();
  const m = month.getMonth();
  const today = toIso(new Date());
  const daysInMonth = new Date(year, m + 1, 0).getDate();
  const blanks = month.getDay(); // Sunday first

  const move = (step: number) => setMonth(new Date(year, m + step, 1));

  return (
    <Box padding={3} style={{ width: 268 }}>
      <Flex justifyContent="space-between" alignItems="center" paddingBottom={2}>
        <Typography fontWeight="bold">{month.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</Typography>
        <Flex gap={1}>
          <IconButton type="button" label="Previous month" variant="ghost" disabled={toIso(month) <= min} onClick={() => move(-1)}>
            <ChevronLeft />
          </IconButton>
          <IconButton
            type="button"
            label="Next month"
            variant="ghost"
            disabled={toIso(new Date(year, m + 1, 1)) > max}
            onClick={() => move(1)}
          >
            <ChevronRight />
          </IconButton>
        </Flex>
      </Flex>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 34px)', justifyItems: 'center', rowGap: 2 }}>
        {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => (
          <Typography key={i} variant="pi" textColor="neutral500">
            {d}
          </Typography>
        ))}
        {Array.from({ length: blanks }, (_, i) => (
          <span key={`blank-${i}`} />
        ))}
        {Array.from({ length: daysInMonth }, (_, i) => {
          const iso = toIso(new Date(year, m, i + 1));
          const selected = iso === value;
          const disabled = iso < min || iso > max;
          return (
            <button
              key={iso}
              type="button"
              aria-label={iso}
              aria-pressed={selected}
              disabled={disabled}
              onClick={() => onPick(iso)}
              style={{
                width: 32,
                height: 32,
                borderRadius: '50%',
                border: iso === today && !selected ? `1px solid ${BLUE}` : '1px solid transparent',
                background: selected ? BLUE : 'transparent',
                color: selected ? '#fff' : 'inherit',
                opacity: disabled ? 0.35 : 1,
                cursor: disabled ? 'default' : 'pointer',
                fontSize: 13,
              }}
            >
              {i + 1}
            </button>
          );
        })}
      </div>
    </Box>
  );
};

export const DateField = ({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: string;
  min: string;
  max: string;
  onChange: (value: string) => void;
}) => {
  const [open, setOpen] = useState(false);
  const [focused, setFocused] = useState(false);
  const invalid = !focused && value !== '' && (!isIsoDate(value) || value < min || value > max);
  const active = focused || open;
  const color = invalid ? '#d02b20' : active ? BLUE : '#8e8ea9';

  return (
    <div style={{ flex: 1, minWidth: 0 }}>
      <fieldset
        style={{
          margin: 0,
          minWidth: 0,
          // Thicken the border itself when focused: a box-shadow ignores the legend's gap
          // and draws a line through the label. Padding shrinks by 1px so nothing shifts.
          padding: active ? '0 5px 3px 11px' : '0 6px 4px 12px',
          borderRadius: 4,
          border: `${active ? 2 : 1}px solid ${color}`,
        }}
      >
        <legend style={{ padding: '0 4px' }}>
          <Typography variant="pi" style={{ color: active || invalid ? color : undefined }}>
            {label}
          </Typography>
        </legend>
        <Flex alignItems="center" gap={1}>
          <input
            type="text"
            inputMode="numeric"
            aria-label={label}
            aria-invalid={invalid}
            maxLength={10}
            value={value}
            onFocus={() => {
              setFocused(true);
              onChange(value);
            }}
            onBlur={() => setFocused(false)}
            onChange={(e) => onChange(e.target.value.trim())}
            style={{
              flex: 1,
              minWidth: 0,
              height: 32,
              border: 0,
              outline: 'none',
              boxShadow: 'none',
              background: 'transparent',
              color: 'inherit',
              fontSize: 15,
            }}
          />
          <Popover.Root open={open} onOpenChange={setOpen}>
            <Popover.Trigger>
              <button
                type="button"
                aria-label={`Open ${label.toLowerCase()} calendar`}
                style={{ display: 'flex', padding: 6, border: 0, background: 'none', cursor: 'pointer', color: 'inherit' }}
              >
                <Calendar width="18px" height="18px" />
              </button>
            </Popover.Trigger>
            <Popover.Content style={{ maxHeight: 'none' }}>
              <MonthGrid
                value={value}
                min={min}
                max={max}
                onPick={(v) => {
                  onChange(v);
                  setOpen(false);
                }}
              />
            </Popover.Content>
          </Popover.Root>
        </Flex>
      </fieldset>
      <Box paddingLeft={3} paddingTop={1}>
        <Typography variant="pi" textColor={invalid ? 'danger600' : 'neutral600'}>
          YYYY-MM-DD
        </Typography>
      </Box>
    </div>
  );
};
