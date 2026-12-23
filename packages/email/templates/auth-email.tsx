import {
  Body,
  Button,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Preview,
  Section,
  Text,
} from "@react-email/components";

// The marquee look, kept simple for email clients: ink on paper, a heavy
// condensed wordmark, square ink button, no radius, no shadow. Email clients
// can't load Anton reliably, so the stack falls back to Impact.

const INK = "#111111";
const PAPER = "#ffffff";
const MUTED = "#555555";
const DISPLAY = "Anton, Impact, 'Arial Narrow Bold', sans-serif";
const TEXT =
  "Geist, -apple-system, 'Segoe UI', Helvetica, Arial, 'PingFang HK', 'Microsoft JhengHei', sans-serif";

export interface AuthEmailProperties {
  readonly action?: string;
  readonly body?: string;
  readonly fallback?: string;
  readonly heading: string;
  readonly ignore?: string;
  readonly lang: string;
  readonly preview: string;
  readonly url?: string;
  readonly wordmark?: string;
}

export const AuthEmail = ({
  action,
  body,
  fallback,
  heading,
  ignore,
  lang,
  preview,
  url,
  wordmark,
}: AuthEmailProperties) => (
  <Html lang={lang}>
    <Head />
    <Preview>{preview}</Preview>
    <Body style={{ backgroundColor: PAPER, color: INK, fontFamily: TEXT }}>
      <Container style={{ maxWidth: 560, padding: "32px 24px" }}>
        {wordmark ? (
          <>
            <Text
              style={{
                fontFamily: DISPLAY,
                fontSize: 40,
                lineHeight: "40px",
                margin: 0,
                textTransform: "uppercase",
              }}
            >
              {wordmark}
            </Text>
            <Hr
              style={{ borderColor: INK, borderWidth: 2, margin: "24px 0" }}
            />
          </>
        ) : null}
        <Heading
          as="h1"
          style={{
            fontFamily: DISPLAY,
            fontSize: 32,
            fontWeight: 400,
            lineHeight: "34px",
            margin: body ? "0 0 16px" : "0 0 24px",
            textTransform: "uppercase",
          }}
        >
          {heading}
        </Heading>
        {body ? (
          <Text
            style={{ fontSize: 16, lineHeight: "24px", margin: "0 0 24px" }}
          >
            {body}
          </Text>
        ) : null}
        {url && action ? (
          <>
            <Section>
              <Button
                href={url}
                style={{
                  backgroundColor: INK,
                  borderRadius: 0,
                  color: PAPER,
                  display: "inline-block",
                  fontSize: 16,
                  fontWeight: 600,
                  padding: "14px 24px",
                  textDecoration: "none",
                }}
              >
                {action}
              </Button>
            </Section>
            {fallback ? (
              <Text
                style={{ color: MUTED, fontSize: 14, margin: "24px 0 4px" }}
              >
                {fallback}
              </Text>
            ) : null}
            <Text
              style={{
                color: MUTED,
                fontSize: 14,
                margin: 0,
                wordBreak: "break-all",
              }}
            >
              {url}
            </Text>
          </>
        ) : null}
        {ignore ? (
          <>
            <Hr
              style={{ borderColor: INK, borderWidth: 1, margin: "24px 0" }}
            />
            <Text style={{ color: MUTED, fontSize: 14, margin: 0 }}>
              {ignore}
            </Text>
          </>
        ) : null}
      </Container>
    </Body>
  </Html>
);
