/**
 * "Date range" dialog, like Search Console's: longer preset ranges or a custom start / end date.
 * The value is the `days` report parameter: a number of days, or "YYYY-MM-DD..YYYY-MM-DD".
 */
import { useEffect, useState, type FormEvent } from 'react';
import { Box, Button, Flex, Modal, Typography } from '@strapi/design-system';
import { RANGE_MORE, customRange, parseCustomRange } from '../utils/report';
import { DateField, isIsoDate } from './DateField';

interface DateRangeModalProps {
  open: boolean;
  value: string;
  /** The period currently shown, used to prefill the custom dates. */
  startDate: string;
  endDate: string;
  onClose: () => void;
  onApply: (value: string) => void;
}

const CUSTOM = 'custom';

// Search Console keeps 16 months of data.
const MAX_HISTORY_DAYS = 480;

const isoDaysAgo = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const DateRangeModal = ({ open, value, startDate, endDate, onClose, onApply }: DateRangeModalProps) => {
  const [choice, setChoice] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');

  // Start from what the report shows each time the dialog opens.
  useEffect(() => {
    if (!open) return;
    const custom = parseCustomRange(value);
    setChoice(custom ? CUSTOM : RANGE_MORE.some((r) => r.value === value) ? value : '');
    setStart(custom?.start ?? startDate);
    setEnd(custom?.end ?? endDate);
  }, [open]);

  const min = isoDaysAgo(MAX_HISTORY_DAYS);
  const max = isoDaysAgo(0);
  const next = choice === CUSTOM ? customRange(start, end) : choice;
  const valid = choice === CUSTOM ? isIsoDate(start) && isIsoDate(end) && start <= end && start >= min && end <= max : Boolean(choice);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    onApply(next);
    onClose();
  };

  const radio = (id: string, label: string) => (
    <label key={id} style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '10px 0', cursor: 'pointer' }}>
      <input
        type="radio"
        name="date-range"
        checked={choice === id}
        onChange={() => setChoice(id)}
        style={{ width: 18, height: 18, margin: 0, accentColor: '#0b57d0' }}
      />
      <Typography style={{ fontSize: 15 }}>{label}</Typography>
    </label>
  );

  return (
    <Modal.Root open={open} onOpenChange={(o: boolean) => !o && onClose()}>
      <Modal.Content>
        <form onSubmit={submit} noValidate>
          <Modal.Header>
            <Modal.Title>Date range</Modal.Title>
          </Modal.Header>
          <Modal.Body>
            {RANGE_MORE.map((r) => radio(r.value, r.label))}
            {radio(CUSTOM, 'Custom')}
            <Box paddingLeft={8} paddingTop={2}>
              <Flex gap={2} alignItems="flex-start">
                <DateField
                  label="Start date"
                  value={start}
                  min={min}
                  max={isIsoDate(end) ? end : max}
                  onChange={(v) => {
                    setStart(v);
                    setChoice(CUSTOM);
                  }}
                />
                <span style={{ paddingTop: 20 }}>-</span>
                <DateField
                  label="End date"
                  value={end}
                  min={isIsoDate(start) ? start : min}
                  max={max}
                  onChange={(v) => {
                    setEnd(v);
                    setChoice(CUSTOM);
                  }}
                />
              </Flex>
            </Box>
          </Modal.Body>
          <Modal.Footer>
            <Button type="button" variant="tertiary" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={!valid || next === value}>
              Apply
            </Button>
          </Modal.Footer>
        </form>
      </Modal.Content>
    </Modal.Root>
  );
};
