import React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { cn } from '../../lib/cn';

interface ModalDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  variant?: 'modal' | 'drawer';
  children: React.ReactNode;
  className?: string;
}

export const ModalDrawer: React.FC<ModalDrawerProps> = ({
  open,
  onOpenChange,
  title,
  description,
  variant = 'modal',
  children,
  className,
}) => {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-[#0A0B0F]/55 backdrop-blur-[2px] transition-opacity duration-200" />
        <Dialog.Content
          className={cn(
            'fixed z-50 bg-white text-[#0F172A] shadow-2xl border border-[#E2E8F0] focus:outline-none flex flex-col',
            variant === 'drawer'
              ? 'inset-y-0 right-0 w-full max-w-lg border-l h-full'
              : 'left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[calc(100vw-2rem)] max-w-2xl max-h-[90vh] rounded-xl',
            className
          )}
        >
          <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-[#E2E8F0] shrink-0">
            <div className="space-y-0.5">
              <Dialog.Title className="text-base font-bold text-[#0F172A]">
                {title}
              </Dialog.Title>
              {description && (
                <Dialog.Description className="text-xs text-[#475569] leading-relaxed">
                  {description}
                </Dialog.Description>
              )}
            </div>
            <Dialog.Close
              aria-label="Close panel"
              className="p-1.5 rounded-lg text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </Dialog.Close>
          </div>
          <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
};
