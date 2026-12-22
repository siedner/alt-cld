import React from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import ConnectAccount from './ConnectAccount';

export default function AddAccountDialog({ open, onOpenChange, onConnected }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md max-h-[92dvh] overflow-y-auto cd-scroll">
        <DialogHeader>
          <DialogTitle className="pr-6 text-lg font-semibold">Add another account</DialogTitle>
          <DialogDescription>Its three values are on one page of that account&apos;s Cloudinary settings.</DialogDescription>
        </DialogHeader>
        <ConnectAccount onConnected={onConnected} submitLabel="Add account" />
      </DialogContent>
    </Dialog>
  );
}
