import type { ReactNode } from 'react';
import { Box, Flex, Typography } from '@strapi/design-system';

interface MetricCardProps {
  label: string;
  value: string;
  change?: (onColor: boolean) => ReactNode;
  source?: string;
  color: string;
  /** When set, the card toggles a chart line (filled with `color` while on). */
  active?: boolean;
  onToggle?: () => void;
}

/** KPI card. Clickable cards toggle their line on the chart, like Search Console. */
export const MetricCard = ({ label, value, change, source, color, active, onToggle }: MetricCardProps) => {
  const toggleable = Boolean(onToggle);
  const filled = toggleable && active;

  const boxProps = {
    hasRadius: true,
    padding: 4,
    background: filled ? undefined : 'neutral0',
    borderColor: filled ? undefined : ('neutral150' as const),
    shadow: 'tableShadow' as const,
    width: '100%',
    textAlign: 'left' as const,
    style: {
      background: filled ? color : undefined,
      border: filled ? `1px solid ${color}` : undefined,
      borderTop: !filled ? `3px solid ${color}` : undefined,
      cursor: toggleable ? 'pointer' : 'default',
      transition: 'background 120ms ease',
    },
  };

  const body = (
    <Flex direction="column" alignItems="flex-start" gap={1}>
      <Flex justifyContent="space-between" width="100%">
        <Typography variant="sigma" textColor={filled ? undefined : 'neutral600'} style={filled ? { color: '#fff' } : undefined}>
          {label}
        </Typography>
        {source && (
          <Typography variant="pi" textColor={filled ? undefined : 'neutral500'} style={filled ? { color: 'rgba(255,255,255,.8)' } : undefined}>
            {source}
          </Typography>
        )}
      </Flex>
      <Typography variant="alpha" textColor={filled ? undefined : 'neutral800'} style={filled ? { color: '#fff' } : undefined}>
        {value}
      </Typography>
      {change ? change(Boolean(filled)) : <Typography variant="pi">&nbsp;</Typography>}
    </Flex>
  );

  return toggleable ? (
    <Box tag="button" type="button" aria-pressed={Boolean(active)} onClick={onToggle} {...boxProps}>
      {body}
    </Box>
  ) : (
    <Box {...boxProps}>{body}</Box>
  );
};
