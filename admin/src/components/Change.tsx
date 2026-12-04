import { Typography } from '@strapi/design-system';

interface ChangeProps {
  value: number | null | undefined;
  /** For average position, where going down is good. */
  invert?: boolean;
  /** '%' for relative change, ' pts' for percentage-point change, '' for raw difference. */
  suffix?: string;
  /** Text colour override, e.g. when shown on a coloured background. */
  color?: string;
}

/** Green ↑ / red ↓ change versus the previous period. */
export const Change = ({ value, invert = false, suffix = '%', color }: ChangeProps) => {
  if (value == null || value === 0) {
    return (
      <Typography variant="pi" textColor={color ? undefined : 'neutral500'} style={color ? { color } : undefined}>
        —
      </Typography>
    );
  }
  const good = invert ? value < 0 : value > 0;
  return (
    <Typography
      variant="pi"
      fontWeight="semiBold"
      textColor={color ? undefined : good ? 'success600' : 'danger600'}
      style={color ? { color } : undefined}
    >
      {value > 0 ? '↑' : '↓'} {Math.abs(value)}
      {suffix}
    </Typography>
  );
};
