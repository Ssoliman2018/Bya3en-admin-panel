'use client';

import { Printer } from 'lucide-react';
import { Button } from '@kit/ui/button';

export function PrintButton() {
  return (
    <Button className="h-9 rounded-lg font-bold" onClick={() => window.print()}>
      <Printer className="size-4" />
      اطبعي أو احفظي PDF
    </Button>
  );
}
