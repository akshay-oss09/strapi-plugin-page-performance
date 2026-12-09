import type { ReactNode } from 'react';
import { Box, Flex, Typography } from '@strapi/design-system';

interface MetricCardProps {
  label: string;
  value: string;
  change?: (onColor: boolean) => ReactNode;
  color: string;
  /** When set, the tile toggles a chart line (filled with `color` while on), like Search Console. */
  active?: boolean;
  onToggle?: () => void;
}

const Checkbox = ({ checked, color }: { checked: boolean; color: string }) => (
  <span
    aria-hidden
    style={{
      width: 14,
      height: 14,
      flexShrink: 0,
      borderRadius: 2,
      border: `2px solid ${checked ? '#fff' : color}`,
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      fontSize: 10,
      lineHeight: 1,
      color,
      background: checked ? '#fff' : 'transparent',
    }}
  >
    {checked ? '✓' : ''}
  </span>
);

/** Search Console–style KPI tile: solid colour while its line is shown on the chart. */
export const MetricCard = ({ label, value, change, color, active, onToggle }: MetricCardProps) => {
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
  };

  return toggleable ? (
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
};
