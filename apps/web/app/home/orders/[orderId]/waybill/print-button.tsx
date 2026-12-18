'use client';

import { Printer } from 'lucide-react';
import { Button } from '@kit/ui/button';

export function PrintButton() {
  return (
    <Button className="rounded-[10px] font-bold" onClick={() => window.print()}>
      <Printer className="size-4" />
      اطبعي
    </Button>
  );
}
