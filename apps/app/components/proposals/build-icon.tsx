import { AmIcon } from "@repo/design-system/components/am-icons";
import { AmSeal } from "@repo/design-system/components/am-seal";
import type { IconName } from "@repo/proposals/icons";

/** A build's icon, or the plain seal when it has none. */
export const BuildIcon = ({
  className,
  name,
  order,
  size,
}: {
  readonly className?: string;
  readonly name: IconName | null;
  /** Staggers icons side by side: 0, 1, 2. Left out, the icon stands still. */
  readonly order?: number;
  readonly size: number;
}) =>
  name ? (
    <AmIcon
      className={className}
      enter={order !== undefined}
      name={name}
      order={order}
      size={size}
    />
  ) : (
    <span
      className={className}
      style={{ display: "inline-block", height: size, width: size }}
    >
      <AmSeal size={size} />
    </span>
  );
