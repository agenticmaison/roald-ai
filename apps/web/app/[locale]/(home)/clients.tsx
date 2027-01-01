import Image, { type StaticImageData } from "next/image";
import capsule48 from "./logos/capsule48.webp";
import jbc from "./logos/jbc.svg";
import kycManagement from "./logos/kyc-management.svg";
import pointOf from "./logos/point-of.svg";
import polkaportEast from "./logos/polkaport-east.png";
import sanj from "./logos/sanj.png";

// The heights make the logos look equally large.
const CLIENTS: readonly (readonly [
  name: string,
  logo: StaticImageData,
  height: number,
])[] = [
  ["KYC Management", kycManagement, 34],
  ["Capsule48", capsule48, 34],
  ["SANJ", sanj, 46],
  ["JBC", jbc, 62],
  ["Polkaport East", polkaportEast, 42],
  ["Point.of", pointOf, 36],
];

export const Clients = ({ title }: { readonly title: string }) => (
  <section className="bg-background wide:moving:bg-transparent px-(--gutter) pt-10 wide:pt-0 pb-18 wide:pb-[24vh]">
    <h2
      className="font-semibold huge:text-[1.5625rem] text-[1.25rem]/[1.3] wide:text-[1.375rem] tracking-[-0.01em] waiting:opacity-0"
      data-house="clients-title"
    >
      {title}
    </h2>
    <ul className="mt-7.5 grid wide:w-fit grid-cols-2 wide:grid-cols-[repeat(3,auto)] items-center medium:gap-9 gap-x-6 wide:gap-x-14 gap-y-8.5 wide:gap-y-11 huge:[zoom:1.2]">
      {CLIENTS.map(([name, logo, height]) => (
        <li className="waiting:opacity-0" data-house="client" key={name}>
          <Image
            alt={name}
            className="w-auto max-w-[min(150px,100%)] medium:max-w-[130px] wide:max-w-44 object-contain object-left brightness-0 invert-88 sepia-10"
            loading="eager"
            src={logo}
            style={{ height }}
          />
        </li>
      ))}
    </ul>
  </section>
);
