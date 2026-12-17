"use client";

// Development-only design specimen (see page.tsx). English-only by design:
// it is a tool for building Roald, not a page users read.

import { DisplayHeading } from "@repo/design-system/components/display-heading";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@repo/design-system/components/ui/alert-dialog";
import {
  Avatar,
  AvatarFallback,
} from "@repo/design-system/components/ui/avatar";
import { Badge } from "@repo/design-system/components/ui/badge";
import { Button } from "@repo/design-system/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@repo/design-system/components/ui/card";
import { Checkbox } from "@repo/design-system/components/ui/checkbox";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@repo/design-system/components/ui/dialog";
import { Input } from "@repo/design-system/components/ui/input";
import { Label } from "@repo/design-system/components/ui/label";
import { Progress } from "@repo/design-system/components/ui/progress";
import {
  RadioGroup,
  RadioGroupItem,
} from "@repo/design-system/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@repo/design-system/components/ui/select";
import { Separator } from "@repo/design-system/components/ui/separator";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@repo/design-system/components/ui/sheet";
import { Skeleton } from "@repo/design-system/components/ui/skeleton";
import { Spinner } from "@repo/design-system/components/ui/spinner";
import { Switch } from "@repo/design-system/components/ui/switch";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@repo/design-system/components/ui/tabs";
import { Textarea } from "@repo/design-system/components/ui/textarea";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@repo/design-system/components/ui/tooltip";
import { Wordmark } from "@repo/design-system/components/wordmark";
import { ArrowRightIcon, PlusIcon } from "lucide-react";
import { useTheme } from "next-themes";
import { type ReactNode, useEffect, useState } from "react";
import { toast } from "sonner";

const swatches = [
  ["background", "bg-background", "Ground"],
  ["foreground", "bg-foreground", "Ink"],
  ["accent", "bg-accent", "Vermilion: Roald, and what waits on the user"],
  ["muted", "bg-muted", "Muted surface"],
  ["muted-foreground", "bg-muted-foreground", "Muted text"],
  ["border", "bg-border", "Hairline"],
  ["input", "bg-input", "Control boundary"],
  ["ring", "bg-ring", "Focus ring"],
] as const;

const buttonVariants = [
  "default",
  "secondary",
  "outline",
  "ghost",
  "link",
  "destructive",
] as const;

const variantLabels: Record<(typeof buttonVariants)[number], string> = {
  default: "Default",
  secondary: "Secondary",
  outline: "Outline",
  ghost: "Ghost",
  link: "Link",
  destructive: "Delete interview",
};

const Section = ({
  title,
  children,
}: {
  readonly title: string;
  readonly children: ReactNode;
}) => (
  <section className="flex flex-col gap-6 border-foreground border-t pt-6">
    <h2 className="label-caps text-muted-foreground">{title}</h2>
    {children}
  </section>
);

const ThemeToggle = () => {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  return (
    <fieldset className="flex gap-0">
      <legend className="sr-only">Theme</legend>
      {(["light", "dark", "system"] as const).map((option) => (
        <Button
          aria-pressed={mounted ? theme === option : undefined}
          className="-ml-px capitalize first:ml-0 aria-pressed:border-foreground aria-pressed:bg-foreground aria-pressed:text-background"
          key={option}
          onClick={() => setTheme(option)}
          variant="outline"
        >
          {option}
        </Button>
      ))}
    </fieldset>
  );
};

export const Specimen = () => (
  <main className="mx-auto flex w-full max-w-5xl flex-col gap-14 px-5 py-8 sm:px-8 sm:py-12">
    <header className="flex flex-wrap items-center justify-between gap-6">
      <Wordmark size="md" />
      <ThemeToggle />
    </header>

    <Section title="Type">
      <div className="flex flex-col gap-8">
        <DisplayHeading>Your three builds</DisplayHeading>
        <div className="flex flex-col gap-2">
          <span className="label-caps text-muted-foreground">
            Figure, one per screen
          </span>
          <DisplayHeading as="p" size="figure">
            HK$48,000
          </DisplayHeading>
        </div>
        <DisplayHeading as="h3" size="section">
          Section heading
        </DisplayHeading>
        <div className="flex max-w-prose flex-col gap-3">
          <p className="text-xl">
            Geist 400 at 20px. Tell Roald how your business runs.
          </p>
          <p>
            Geist 400 at 16px, the body size. Roald asks how orders come in, who
            handles them, and where the time goes. Then he proposes three things
            we can build.
          </p>
          <p className="font-medium">Geist 500. Emphasis inside a line.</p>
          <p className="font-semibold">Geist 600. Card and dialog titles.</p>
          <p className="font-[650]">Geist 650, the heaviest text weight.</p>
          <p className="text-muted-foreground text-sm">
            Muted, 14px. Secondary notes and descriptions.
          </p>
          <p className="label-caps">Geist Mono small capitals · label</p>
        </div>
        <div className="flex flex-col gap-3" lang="zh-Hant">
          <DisplayHeading as="p" size="section">
            三個方案 ROALD
          </DisplayHeading>
          <p className="max-w-prose">
            告訴 Roald 你的業務如何運作，他會提出三個我們可以為你打造的方案。
          </p>
          <p className="label-caps">電郵地址 · Chiron Hei HK</p>
        </div>
      </div>
    </Section>

    <Section title="Colour">
      <div className="grid grid-cols-2 gap-px bg-border sm:grid-cols-4">
        {swatches.map(([token, className, note]) => (
          <div className="flex flex-col gap-3 bg-background p-4" key={token}>
            <div className={`h-16 border border-foreground/15 ${className}`} />
            <div className="flex flex-col gap-1">
              <span className="label-caps">{token}</span>
              <span className="text-muted-foreground text-sm">{note}</span>
            </div>
          </div>
        ))}
      </div>
      <p className="max-w-prose">
        Vermilion marks <span className="font-medium text-accent">Roald</span>{" "}
        and{" "}
        <span className="font-medium text-accent">
          whatever is waiting on you
        </span>
        . It never decorates. <Badge variant="accent">Your turn</Badge>
      </p>
    </Section>

    <Section title="Buttons">
      <div className="flex flex-wrap items-center gap-3">
        {buttonVariants.map((variant) => (
          <Button key={variant} variant={variant}>
            {variantLabels[variant]}
          </Button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button>
          Start the interview <ArrowRightIcon />
        </Button>
        <Button size="lg" variant="outline">
          Large outline
        </Button>
        <Button aria-label="Add" size="icon" variant="outline">
          <PlusIcon />
        </Button>
        <Button disabled>Disabled</Button>
        <Button disabled variant="outline">
          Disabled
        </Button>
        <Button>
          <Spinner /> Working
        </Button>
      </div>
    </Section>

    <Section title="Form controls">
      <form
        className="grid max-w-xl gap-6"
        onSubmit={(event) => event.preventDefault()}
      >
        <div className="grid gap-2">
          <Label htmlFor="specimen-name">Business name</Label>
          <Input id="specimen-name" placeholder="Wing Kee Trading" />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="specimen-email">Email</Label>
          <Input
            aria-describedby="specimen-email-error"
            aria-invalid
            defaultValue="owner@"
            id="specimen-email"
            type="email"
          />
          <p
            className="font-medium text-accent text-sm"
            id="specimen-email-error"
          >
            Enter a full email address.
          </p>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="specimen-notes">How do orders come in?</Label>
          <Textarea
            id="specimen-notes"
            placeholder="By phone, WhatsApp and a spreadsheet…"
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="specimen-size">Team size</Label>
          <Select>
            <SelectTrigger id="specimen-size">
              <SelectValue placeholder="Choose one" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="1-5">1 to 5</SelectItem>
              <SelectItem value="6-20">6 to 20</SelectItem>
              <SelectItem value="21-100">21 to 100</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="flex items-center gap-3">
          <Checkbox defaultChecked id="specimen-terms" />
          <Label className="label-caps" htmlFor="specimen-terms">
            Email me the proposal
          </Label>
        </div>
        <RadioGroup className="gap-4" defaultValue="cantonese">
          {[
            ["cantonese", "Cantonese"],
            ["english", "English"],
          ].map(([value, label]) => (
            <div className="flex items-center gap-3" key={value}>
              <RadioGroupItem id={`specimen-${value}`} value={value} />
              <Label htmlFor={`specimen-${value}`}>{label}</Label>
            </div>
          ))}
        </RadioGroup>
        <div className="flex items-center gap-3">
          <Switch id="specimen-switch" />
          <Label htmlFor="specimen-switch">Remind me tomorrow</Label>
        </div>
        <div>
          <Button type="submit">Continue</Button>
        </div>
      </form>
    </Section>

    <Section title="Overlays">
      <div className="flex flex-wrap gap-3">
        <Dialog>
          <DialogTrigger asChild>
            <Button variant="outline">Open dialog</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Save and leave?</DialogTitle>
              <DialogDescription>
                Your answers are saved. You can pick up the interview where you
                left off.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <DialogClose asChild>
                <Button variant="outline">Stay</Button>
              </DialogClose>
              <DialogClose asChild>
                <Button>Save and leave</Button>
              </DialogClose>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant="destructive">Delete interview</Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete this interview?</AlertDialogTitle>
              <AlertDialogDescription>
                Your answers and Roald’s proposals are deleted. This can’t be
                undone.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Keep it</AlertDialogCancel>
              <AlertDialogAction>Delete</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
        <Sheet>
          <SheetTrigger asChild>
            <Button variant="outline">Open sheet</Button>
          </SheetTrigger>
          <SheetContent>
            <SheetHeader>
              <SheetTitle>Your interview</SheetTitle>
              <SheetDescription>
                Seven of twelve topics covered.
              </SheetDescription>
            </SheetHeader>
          </SheetContent>
        </Sheet>
        <Button
          onClick={() =>
            toast("Answers saved", {
              description: "Roald will pick up where you left off.",
            })
          }
          variant="outline"
        >
          Show toast
        </Button>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost">Hover for tooltip</Button>
          </TooltipTrigger>
          <TooltipContent>Prices are estimates until we talk.</TooltipContent>
        </Tooltip>
      </div>
    </Section>

    <Section title="Surfaces and status">
      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <span className="label-caps text-muted-foreground">Option A</span>
            <CardTitle>Order intake on WhatsApp</CardTitle>
            <CardDescription>
              Orders arrive in one place, priced and confirmed.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <DisplayHeading as="p" size="section">
              HK$48,000
            </DisplayHeading>
          </CardContent>
          <CardFooter className="gap-3">
            <Button>Choose this</Button>
            <Badge variant="outline">Six weeks</Badge>
          </CardFooter>
        </Card>
        <div className="flex flex-col gap-6">
          <Tabs defaultValue="answers">
            <TabsList>
              <TabsTrigger value="answers">Answers</TabsTrigger>
              <TabsTrigger value="options">Options</TabsTrigger>
              <TabsTrigger value="price">Price</TabsTrigger>
            </TabsList>
            <TabsContent value="answers">
              <p className="text-muted-foreground">Twelve answers so far.</p>
            </TabsContent>
            <TabsContent value="options">Three options.</TabsContent>
            <TabsContent value="price">One price per option.</TabsContent>
          </Tabs>
          <div className="flex flex-col gap-2">
            <span className="label-caps text-muted-foreground">
              Interview · 7 of 12
            </span>
            <Progress value={58} />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Badge>Default</Badge>
            <Badge variant="secondary">Secondary</Badge>
            <Badge variant="outline">Outline</Badge>
            <Badge variant="accent">Waiting on you</Badge>
          </div>
          <div className="flex items-center gap-4">
            <Avatar>
              <AvatarFallback>WK</AvatarFallback>
            </Avatar>
            <Separator className="h-10" orientation="vertical" />
            <div className="flex flex-1 flex-col gap-2">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-4 w-1/2" />
            </div>
          </div>
        </div>
      </div>
    </Section>

    <Section title="Empty state">
      <div className="flex flex-col items-start gap-4 border border-border p-8">
        <DisplayHeading as="p" size="section">
          No interviews yet
        </DisplayHeading>
        <p className="max-w-prose text-muted-foreground">
          Start one and Roald will ask how your business runs.
        </p>
        <Button>Start the interview</Button>
      </div>
    </Section>
  </main>
);
