import {
  Body,
  Button,
  Container,
  Head,
  Heading,
  Html,
  Img,
  Preview,
  Section,
  Text,
} from "@react-email/components";

// The Agentic Maison email: a black band with the seal, then the message on
// stone. Email clients can't load our typeface, so the text is Helvetica.

const BLACK = "#0E0D0A";
const STONE = "#D8D5CE";
const SOFT = "#575145";
const RULE = "#BBB6AB";
const BRONZE = "#B8895A";
const FONT =
  "Helvetica, Arial, 'PingFang TC', 'PingFang HK', 'Microsoft JhengHei', sans-serif";

const PARAGRAPH = { fontSize: 17, lineHeight: "26px", margin: "18px 0 0" };

export interface MessageEmailProperties {
  readonly action?: string;
  readonly body: readonly string[];
  readonly brand: string;
  readonly footer: string;
  readonly heading: string;
  readonly lang: string;
  /** Shown large, as one string, so it can be copied. */
  readonly number?: string;
  readonly preview: string;
  /** Address of the seal's picture. */
  readonly seal: string;
  readonly url?: string;
}

export const MessageEmail = ({
  action,
  body,
  brand,
  footer,
  heading,
  lang,
  number,
  preview,
  seal,
  url,
}: MessageEmailProperties) => (
  <Html lang={lang}>
    <Head />
    <Preview>{preview}</Preview>
    <Body
      style={{
        backgroundColor: STONE,
        color: BLACK,
        fontFamily: FONT,
        margin: 0,
      }}
    >
      <Container style={{ maxWidth: 640, width: "100%" }}>
        <Section style={{ backgroundColor: BLACK, padding: "16px 30px" }}>
          <Img
            alt={brand}
            height="80"
            src={seal}
            style={{ color: STONE, fontSize: 20 }}
            width="80"
          />
        </Section>
        <Section style={{ padding: "44px 40px 32px" }}>
          <Heading
            as="h1"
            style={{
              fontSize: 38,
              fontWeight: 700,
              letterSpacing: "-0.025em",
              lineHeight: "43px",
              margin: 0,
            }}
          >
            {heading}
          </Heading>
          {body.map((paragraph) => (
            <Text key={paragraph} style={PARAGRAPH}>
              {paragraph}
            </Text>
          ))}
          {number ? (
            <Text
              style={{
                borderBottom: `1px solid ${RULE}`,
                borderTop: `1px solid ${RULE}`,
                fontSize: 52,
                fontWeight: 700,
                letterSpacing: "0.14em",
                lineHeight: "52px",
                margin: "26px 0 0",
                padding: "26px 0 22px",
              }}
            >
              {number}
            </Text>
          ) : null}
          {url && action ? (
            <Button
              href={url}
              style={{
                backgroundColor: BRONZE,
                color: BLACK,
                display: "inline-block",
                fontSize: 18,
                fontWeight: 700,
                lineHeight: "24px",
                marginTop: 30,
                padding: "19px 34px",
              }}
            >
              {action}
            </Button>
          ) : null}
          <Text
            style={{
              borderTop: `1px solid ${RULE}`,
              color: SOFT,
              fontSize: 16,
              lineHeight: "25px",
              margin: "56px 0 0",
              paddingTop: 20,
            }}
          >
            {footer}
          </Text>
        </Section>
      </Container>
    </Body>
  </Html>
);
