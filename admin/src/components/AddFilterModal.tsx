import { useEffect, useState, type FormEvent } from 'react';
import {
  Button,
  Checkbox,
  Flex,
  Loader,
  Modal,
  SingleSelect,
  SingleSelectOption,
  TextInput,
  Typography,
} from '@strapi/design-system';
import { useFetchClient } from '@strapi/admin/strapi-admin';
import { PLUGIN_ID } from '../utils/format';
import {
  FILTER_DIMENSIONS,
  rowLabel,
  type FilterDimension,
  type Operator,
  type ReportFilter,
  type TableRow,
} from '../utils/report';

interface AddFilterModalProps {
  /** Dimension chosen in the "+ Add filter" menu; the dialog is open while this is set. */
  dimension: FilterDimension | null;
  onClose: () => void;
  onAdd: (filter: ReportFilter) => void;
  /** Current report period: the value list is loaded from GSC for it. */
  days: string;
}

/**
 * "+ Add filter" dialog, like Search Console's: query and page take typed text, country and
 * device are checkboxes (several can be ticked).
 */

// The match menu of the typed filters, worded as in Search Console.
const TEXT_MATCHES: Record<'query' | 'page', { placeholder: string; options: { value: Operator; label: string }[] }> = {
  query: {
    placeholder: 'Keyword',
    options: [
      { value: 'contains', label: 'Queries containing' },
      { value: 'notContains', label: 'Queries not containing' },
      { value: 'equals', label: 'Exact query' },
      { value: 'includingRegex', label: 'Custom (regex)' },
    ],
  },
  page: {
    placeholder: 'URL or text',
    options: [
      { value: 'contains', label: 'URLs containing' },
      { value: 'notContains', label: 'URLs not containing' },
      { value: 'equals', label: 'Exact URL' },
      { value: 'includingRegex', label: 'Custom (regex)' },
    ],
  },
};

const DEVICES = ['DESKTOP', 'MOBILE', 'TABLET'];

export const AddFilterModal = ({ dimension: chosen, onClose, onAdd, days }: AddFilterModalProps) => {
  const { get } = useFetchClient();
  const open = chosen != null;
  const dimension: FilterDimension = chosen ?? 'query';
  const text = dimension === 'query' || dimension === 'page' ? TEXT_MATCHES[dimension] : null;
  const [operator, setOperator] = useState<Operator>('contains');
  const [expression, setExpression] = useState('');
  const [checked, setChecked] = useState<string[]>([]);
  const [values, setValues] = useState<TableRow[]>([]);
  const [loadingValues, setLoadingValues] = useState(false);
  const [valuesError, setValuesError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setOperator(dimension === 'query' || dimension === 'page' ? 'contains' : 'equals');
      setExpression('');
      setChecked([]);
    }
  }, [open, dimension]);

  // Countries (and search appearances) are listed from what GSC has for the period.
  useEffect(() => {
    if (!open || dimension === 'query' || dimension === 'page' || dimension === 'device') return undefined;
    let cancelled = false;
    setLoadingValues(true);
    setValuesError(null);
    setValues([]);
    get(`/${PLUGIN_ID}/report/table?dimension=${dimension}&days=${days}`)
      .then((res: any) => {
        if (cancelled) return;
        const data = res.data.data;
        setValues(data.rows || []);
        if (data.errors?.gsc) setValuesError(data.errors.gsc);
      })
      .catch((err: any) => {
        if (!cancelled) setValuesError(err?.message || 'Could not load values from Search Console');
      })
      .finally(() => {
        if (!cancelled) setLoadingValues(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, dimension, days]);

  const choices = dimension === 'device' ? DEVICES : values.map((r) => r.key);
  // Several ticked values travel as one comma-separated expression (the codes have no commas).
  const value = text ? expression.trim() : checked.join(',');

  const toggle = (key: string) =>
    setChecked((list) => (list.includes(key) ? list.filter((k) => k !== key) : [...list, key]));

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    if (!value) return;
    onAdd({ dimension, operator, expression: value });
    onClose();
  };

  return (
    <Modal.Root open={open} onOpenChange={(o: boolean) => !o && onClose()}>
      <Modal.Content>
        <form onSubmit={submit}>
          <Modal.Header>
            <Modal.Title>{FILTER_DIMENSIONS.find((d) => d.value === dimension)?.label ?? dimension}</Modal.Title>
          </Modal.Header>
          <Modal.Body>
            {text ? (
              <Flex direction="column" alignItems="stretch" gap={4}>
                <SingleSelect
                  aria-label="Match"
                  value={operator}
                  onChange={(v: string | number) => setOperator(v as Operator)}
                >
                  {text.options.map((o) => (
                    <SingleSelectOption key={o.value} value={o.value}>
                      {o.label}
                    </SingleSelectOption>
                  ))}
                </SingleSelect>
                <TextInput
                  aria-label={text.placeholder}
                  placeholder={text.placeholder}
                  value={expression}
                  onChange={(e: any) => setExpression(e.target.value)}
                />
              </Flex>
            ) : (
              <Flex direction="column" alignItems="flex-start" gap={4}>
                {loadingValues && <Loader small>Loading values from Search Console…</Loader>}
                {choices.map((key) => (
                  <Checkbox key={key} checked={checked.includes(key)} onCheckedChange={() => toggle(key)}>
                    {rowLabel(dimension, key)}
                  </Checkbox>
                ))}
                {!loadingValues && !valuesError && !choices.length && (
                  <Typography textColor="neutral600">No values in Search Console for this period</Typography>
                )}
                {valuesError && (
                  <Typography variant="pi" textColor="danger600">
                    {valuesError}
                  </Typography>
                )}
              </Flex>
            )}
          </Modal.Body>
          <Modal.Footer>
            <Button variant="tertiary" onClick={onClose} type="button">
              Cancel
            </Button>
            <Button type="submit" disabled={!value}>
              Apply
            </Button>
          </Modal.Footer>
        </form>
      </Modal.Content>
    </Modal.Root>
  );
};
