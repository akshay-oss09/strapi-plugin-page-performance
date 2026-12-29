import { useState, type ReactNode } from 'react';
import { Box, Flex, Typography } from '@strapi/design-system';
import { Question } from '@strapi/icons';

/** Text behind a tile's "?" icon, as in Search Console. */
export interface MetricHelp {
  term: string;
  text: string;
  /** Adds a "Learn more" link. */
  link?: string;
}

interface MetricCardProps {
  help?: MetricHelp;
  label: string;
  value: string;
  change?: (onColor: boolean) => ReactNode;
  color: string;
  /** When set, the tile toggles a chart line (filled with `color` while on), like Search Console. */
  active?: boolean;
  onToggle?: () => void;
}

/** Outlined box with a tick: white on a selected (filled) tile, empty in the metric colour otherwise. */
const Checkbox = ({ checked, color }: { checked: boolean; color: string }) => (
  <svg aria-hidden width="16" height="16" viewBox="0 0 16 16" fill="none" style={{ flexShrink: 0 }}>
    <rect x="1" y="1" width="14" height="14" rx="2" stroke={checked ? '#fff' : color} strokeWidth="2" />
    {checked && <path d="M4 8.2 6.8 11 12 5.4" stroke="#fff" strokeWidth="2" />}
  </svg>
);

/** The "?" on a tile: its explanation shows while the pointer (or keyboard focus) is on it. */
const HelpIcon = ({ help, color }: { help: MetricHelp; color: string }) => {
  const [open, setOpen] = useState(false);

  return (
    // The box is a child of this wrapper, so the pointer can move into it and reach the link.
    <div
      style={{ position: 'absolute', right: 10, bottom: 10, zIndex: open ? 3 : 'auto' }}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setOpen(false)}
      onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
    >
      <button
        type="button"
        aria-label={`About ${help.term}`}
        aria-expanded={open}
        onClick={() => setOpen(true)} // touch screens have no hover
        style={{ display: 'flex', padding: 4, border: 0, background: 'none', cursor: 'help', color }}
      >
        <Question width="16px" height="16px" fill="currentColor" />
      </button>
      {open && (
        <Box position="absolute" style={{ top: '100%', left: 0, width: 280, textAlign: 'left' }}>
          <Box background="neutral0" shadow="popupShadow" hasRadius padding={4}>
            <Typography variant="omega" textColor="neutral800" tag="p">
              <b>{help.term}</b> {help.text}
            </Typography>
            {help.link && (
              <Box paddingTop={3}>
                <a href={help.link} target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'none' }}>
                  <Typography variant="sigma" textColor="neutral600">
                    Learn more
                  </Typography>
                </a>
              </Box>
            )}
          </Box>
        </Box>
      )}
    </div>
  );
};

/** Search Console–style KPI tile: solid colour while its line is shown on the chart. */
export const MetricCard = ({ label, value, change, color, active, onToggle, help }: MetricCardProps) => {
  const toggleable = Boolean(onToggle);
  const filled = !toggleable || Boolean(active);
  const text = filled ? '#fff' : undefined;

  const body = (
    <Flex direction="column" alignItems="flex-start" gap={2} width="100%">
      <Flex gap={2} alignItems="center">
        {toggleable && <Checkbox checked={Boolean(active)} color={color} />}
        <Typography variant="omega" textColor={filled ? undefined : 'neutral700'} style={{ color: text }}>
          {label}
        </Typography>
      </Flex>
      <Typography
        variant="alpha"
        textColor={filled ? undefined : 'neutral800'}
        style={{ color: text, fontSize: 32, fontWeight: 400, lineHeight: 1.1 }}
      >
        {value}
      </Typography>
      {change ? change(filled) : <Typography variant="pi">&nbsp;</Typography>}
    </Flex>
  );

  const style = {
    background: filled ? color : undefined,
    // Grey outline on every tile (coloured while selected), coloured accent under unselected ones
    border: `1px solid ${filled ? color : '#dcdce4'}`,
    borderBottom: filled ? `1px solid ${color}` : `3px solid ${color}`,
    borderRadius: 0,
    cursor: toggleable ? 'pointer' : 'default',
    transition: 'background 120ms ease',
    minHeight: 110,
    height: '100%',
  };

  const card = toggleable ? (
    <Box
      tag="button"
      type="button"
      aria-pressed={Boolean(active)}
      onClick={onToggle}
      padding={5}
      width="100%"
      textAlign="left"
      background={filled ? undefined : 'neutral0'}
      style={style}
    >
      {body}
    </Box>
  ) : (
    <Box padding={5} width="100%" style={style}>
      {body}
    </Box>
  );

  // The icon sits beside the tile, not inside it: a button can't contain another button.
  return (
    <Box position="relative">
      {card}
      {help && <HelpIcon help={help} color={filled ? '#fff' : '#8e8ea9'} />}
    </Box>
  );
};
