import {
  Dialog,
  DialogContent,
  DialogTitle,
} from "@repo/design-system/components/ui/dialog";
import { ICON_NAMES, ICONS, type IconName } from "@repo/proposals/icons";
import { BuildIcon } from "@/components/proposals/build-icon";

export const PANEL =
  "on-table bg-popover grid-rows-[auto_minmax(0,1fr)] max-h-[min(45rem,90dvh)] gap-0 p-0 pt-0 sm:max-w-230 [&>[data-slot=dialog-close]]:top-7 [&>[data-slot=dialog-close]]:right-8 [&>[data-slot=dialog-close]_svg]:size-6";
export const PANEL_TITLE =
  "border-border border-b px-12 py-7 pr-20 font-[650] text-[2rem]/[1.25] tracking-[-0.03em]";

/** The 20 icons, to pick one for a build. */
export const IconDialog = ({
  chosen,
  onChoose,
  onClose,
  open,
}: {
  readonly chosen: IconName | null;
  readonly onChoose: (icon: IconName) => void;
  readonly onClose: () => void;
  readonly open: boolean;
}) => (
  <Dialog onOpenChange={(next) => (next ? undefined : onClose())} open={open}>
    <DialogContent aria-describedby={undefined} className={PANEL}>
      <DialogTitle className={PANEL_TITLE}>Choose an icon</DialogTitle>
      <div className="grid grid-cols-5 gap-px overflow-y-auto px-6 pt-5 pb-7">
        {ICON_NAMES.map((name) => (
          <button
            aria-pressed={name === chosen}
            className="flex h-35.5 flex-col items-center justify-between px-2 pt-5 pb-3 text-center text-[1rem]/[1.25] hover:bg-muted aria-pressed:font-bold aria-pressed:shadow-[inset_0_0_0_3px_var(--pick-line)]"
            key={name}
            onClick={() => onChoose(name)}
            type="button"
          >
            <BuildIcon name={name} size={66} />
            {ICONS[name]}
          </button>
        ))}
      </div>
    </DialogContent>
  </Dialog>
);
