import { useEffect, useState, type FormEvent } from 'react';
import {
  Button,
  Combobox,
  ComboboxOption,
  Flex,
  Loader,
  Modal,
  SingleSelect,
  SingleSelectOption,
  Typography,
} from '@strapi/design-system';
import { useFetchClient } from '@strapi/admin/strapi-admin';
import { PLUGIN_ID, formatNumber } from '../utils/format';
import {
  FILTER_DIMENSIONS,
  OPERATORS,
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
  /** Current report period and search type: the value list is loaded from GSC for these. */
  days: string;
  searchType: string;
}

/**
 * "+ Add filter" dialog, like Search Console's. The values to pick from are the ones
 * Search Console reports for the current period — nothing is hard-coded here.
 */
export const AddFilterModal = ({ dimension: chosen, onClose, onAdd, days, searchType }: AddFilterModalProps) => {
  const { get } = useFetchClient();
  const open = chosen != null;
  const dimension: FilterDimension = chosen ?? 'query';
  const [operator, setOperator] = useState<Operator>('contains');
  const [expression, setExpression] = useState('');
  const [values, setValues] = useState<TableRow[]>([]);
  const [loadingValues, setLoadingValues] = useState(false);
  const [valuesError, setValuesError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setOperator(dimension === 'query' || dimension === 'page' ? 'contains' : 'equals');
      setExpression('');
    }
  }, [open, dimension]);

  // Load the values GSC has for the chosen dimension.
  useEffect(() => {
    if (!open) return undefined;
    let cancelled = false;
    setLoadingValues(true);
    setValuesError(null);
    setValues([]);
    get(`/${PLUGIN_ID}/report/table?dimension=${dimension}&days=${days}&type=${searchType}`)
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
  }, [open, dimension, days, searchType]);

  // Country, device and search appearance are fixed values in GSC: pick one of them.
  const pickOnly = dimension === 'country' || dimension === 'device' || dimension === 'searchAppearance';
  const operators = pickOnly ? OPERATORS.filter((o) => o.value === 'equals' || o.value === 'notEquals') : OPERATORS;

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    const value = expression.trim();
    if (!value) return;
    onAdd({ dimension, operator, expression: value });
    onClose();
  };

  const optionLabel = (r: TableRow) => `${rowLabel(dimension, r.key)} · ${formatNumber(r.impressions)} impr.`;

  return (
    <Modal.Root open={open} onOpenChange={(o: boolean) => !o && onClose()}>
      <Modal.Content>
        <form onSubmit={submit}>
          <Modal.Header>
            <Modal.Title>
              Filter by {(FILTER_DIMENSIONS.find((d) => d.value === dimension)?.label ?? dimension).toLowerCase()}
            </Modal.Title>
          </Modal.Header>
          <Modal.Body>
            <Flex direction="column" alignItems="stretch" gap={4}>
              <Flex direction="column" alignItems="stretch" gap={1}>
                <Typography variant="pi" fontWeight="bold">
                  Match
                </Typography>
                <SingleSelect
                  aria-label="Match"
                  value={operator}
                  onChange={(v: string | number) => setOperator(v as Operator)}
                >
                  {operators.map((o) => (
                    <SingleSelectOption key={o.value} value={o.value}>
                      {o.label}
                    </SingleSelectOption>
                  ))}
                </SingleSelect>
              </Flex>

              <Flex direction="column" alignItems="stretch" gap={1}>
                <Flex justifyContent="space-between">
                  <Typography variant="pi" fontWeight="bold">
                    Value
                  </Typography>
                  {loadingValues && <Loader small>Loading values from Search Console…</Loader>}
                </Flex>

                {pickOnly ? (
                  <SingleSelect
                    aria-label="Value"
                    placeholder={values.length ? 'Choose a value' : 'No values in Search Console for this period'}
                    value={expression || undefined}
                    disabled={!values.length}
                    onChange={(v: string | number) => setExpression(String(v))}
                  >
                    {values.map((r) => (
                      <SingleSelectOption key={r.key} value={r.key}>
                        {optionLabel(r)}
                      </SingleSelectOption>
                    ))}
                  </SingleSelect>
                ) : (
                  <Combobox
                    aria-label="Value"
                    placeholder={`Type or pick a ${dimension} from Search Console`}
                    allowCustomValue
                    autocomplete={{ type: 'list', filter: 'contains' }}
                    value={expression}
                    textValue={expression}
                    onTextValueChange={(v: string) => setExpression(v)}
                    onChange={(v?: string) => setExpression(v ?? '')}
                    onClear={() => setExpression('')}
                  >
                    {values.slice(0, 200).map((r) => (
                      <ComboboxOption key={r.key} value={r.key}>
                        {optionLabel(r)}
                      </ComboboxOption>
                    ))}
                  </Combobox>
                )}

                {valuesError && (
                  <Typography variant="pi" textColor="danger600">
                    {valuesError}
                  </Typography>
                )}
              </Flex>
            </Flex>
          </Modal.Body>
          <Modal.Footer>
            <Button variant="tertiary" onClick={onClose} type="button">
              Cancel
            </Button>
            <Button type="submit" disabled={!expression.trim()}>
              Apply
            </Button>
          </Modal.Footer>
        </form>
      </Modal.Content>
    </Modal.Root>
  );
};
