'use client';

import { Button } from '@/components/Button';

/** The account page's add and change forms share one disclosure group, so only one is open at a time. */
export const ACCOUNT_FORMS = 'account-form';

/**
 * The quiet Cancel after a disclosed form's submit: closes the form's <details> and returns focus to its
 * summary. Without JavaScript the summary itself still closes the form.
 */
export function CancelForm({ disabled }: { disabled?: boolean }) {
  return (
    <Button
      variant="quiet"
      disabled={disabled}
      onClick={(event) => {
        const details = event.currentTarget.closest('details');
        if (!details) return;
        details.open = false;
        details.querySelector<HTMLElement>(':scope > summary')?.focus();
      }}
    >
      Cancel
    </Button>
  );
}
