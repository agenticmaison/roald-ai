import { cn } from "@repo/design-system/lib/utils";
import type { CSSProperties } from "react";
import data from "./am-icons.json";
import "./am-icons.css";

export type AmIconName = keyof typeof data.icons;

const HALVES = [
  { d: "M6.3 -6.43A9 9 0 0 1 -6.43 6.3", gx: "0.99px", gy: "0.99px" },
  { d: "M-6.3 6.43A9 9 0 0 1 6.43 -6.3", gx: "-0.99px", gy: "-0.99px" },
] as const;

/** One icon from the set. `size` is the ring's outer diameter in px; some icons reach past the ring. */
export const AmIcon = ({
  name,
  size = 148,
  order = 0,
  enter = true,
  className,
}: {
  /** To change --size and --scale on a phone. */
  className?: string;
  name: AmIconName;
  size?: number;
  /** Staggers icons that load side by side: 0, 1, 2. */
  order?: number;
  /** Play the seal-to-icon change on load. */
  enter?: boolean;
}) => (
  <span
    aria-hidden="true"
    className={cn("am-icon", enter && "am-icon--enter", className)}
    style={
      {
        "--size": `${size}px`,
        "--scale": size / 200,
        "--j": order,
      } as CSSProperties
    }
  >
    <span className="am-icon__art">
      {/* biome-ignore lint/a11y/noSvgWithoutTitle: the whole icon is hidden from screen readers */}
      <svg className="am-icon__ring" height="1" viewBox="0 0 1 1" width="1">
        <g transform="scale(10)">
          <g className="am-icon__turn">
            {HALVES.map((half) => (
              <g
                className="am-icon__half"
                key={half.d}
                style={{ "--gx": half.gx, "--gy": half.gy } as CSSProperties}
              >
                <path
                  d={half.d}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                />
              </g>
            ))}
          </g>
        </g>
      </svg>
      {data.icons[name].bars.map((bar, i) => {
        const seal = data.seal[i];
        return seal ? (
          <i
            className="am-icon__bar"
            // biome-ignore lint/suspicious/noArrayIndexKey: always the same seven strokes
            key={i}
            style={
              {
                "--x": bar.x,
                "--y": bar.y,
                "--a": bar.a,
                "--p": bar.p,
                "--sx": seal.x,
                "--sy": seal.y,
                "--sa": seal.a,
                "--s": seal.p,
                "--i": i,
              } as CSSProperties
            }
          />
        ) : null;
      })}
    </span>
  </span>
);
