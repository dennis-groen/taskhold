import { CaretDownIcon } from "@/components/icons.ts";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export function ListPicker({
  lists,
  value,
  onChange,
}: {
  lists: readonly { id: string; name: string }[];
  value: string;
  onChange: (listId: string) => void;
}) {
  const current = lists.find((list) => list.id === value);
  if (lists.length < 2) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="relative flex h-10 max-w-[45%] min-w-0 shrink-0 items-center gap-1 rounded-[14px] bg-area-tint px-3 text-sm font-[700] text-area-fg outline-none transition-[scale] duration-150 ease-(--ease-out) after:absolute after:-inset-y-0.5 after:inset-x-0 focus-visible:ring-3 focus-visible:ring-ring/80 active:scale-[0.97] motion-reduce:active:scale-100">
        <span className="truncate">{current?.name}</span>
        <span className="sr-only">, change the list to add to</span>
        <CaretDownIcon aria-hidden weight="bold" className="size-3.5 shrink-0" />
      </DropdownMenuTrigger>
      <ListChoices lists={lists} value={value} onChange={onChange} />
    </DropdownMenu>
  );
}

export function ListChoices({
  lists,
  value,
  onChange,
}: {
  lists: readonly { id: string; name: string }[];
  value: string;
  onChange: (listId: string) => void;
}) {
  return (
    <DropdownMenuContent
      align="end"
      sideOffset={4}
      className="w-auto min-w-48 rounded-[18px] bg-popover p-1.5 shadow-[0_18px_40px_-16px_rgb(0_0_0/0.35)] ring-1 ring-border transition-[opacity,scale] duration-150 ease-(--ease-out) data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0 motion-reduce:transition-none"
    >
      <DropdownMenuRadioGroup value={value} onValueChange={(next: string) => onChange(next)}>
        {lists.map((list) => (
          <DropdownMenuRadioItem
            key={list.id}
            value={list.id}
            closeOnClick
            className="min-h-11 rounded-xl px-3 text-[0.9375rem] font-[550]"
          >
            {list.name}
          </DropdownMenuRadioItem>
        ))}
      </DropdownMenuRadioGroup>
    </DropdownMenuContent>
  );
}
