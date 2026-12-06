import nodemailer, { type Transporter } from "nodemailer";

import { smtpConfigured } from "./config.ts";

/**
 * How an e-mail leaves. Everything else only knows `EmailTransport`, so changing provider means
 * writing another transport. Same shape and same variables as DocDoc (MAIL_HOST, MAIL_PORT,
 * MAIL_SECURE, MAIL_USER, MAIL_PASSWORD, MAIL_FROM, and EMAIL_FROM for the sender's name), so one
 * mail account serves every Codigone site.
 */

export interface OutgoingEmail {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export interface EmailTransport {
  send(message: OutgoingEmail): Promise<void>;
}

export class SmtpTransport implements EmailTransport {
  private readonly transporter: Transporter;
  private readonly from: string;

  constructor(env: Record<string, string | undefined> = process.env) {
    const port = Number(env.MAIL_PORT);
    this.transporter = nodemailer.createTransport({
      host: env.MAIL_HOST,
      port: Number.isInteger(port) && port > 0 ? port : 465,
      secure: (env.MAIL_SECURE?.trim() || "true") === "true",
      auth: { user: env.MAIL_USER, pass: env.MAIL_PASSWORD },
      // A mail server that does not answer must not freeze a request: give up.
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    });
    const name = (env.EMAIL_FROM?.trim() || "Quotes").replace(/["\r\n]/g, "");
    this.from = `"${name}" <${env.MAIL_FROM?.trim() || env.MAIL_USER}>`;
  }

  async send(message: OutgoingEmail): Promise<void> {
    await this.transporter.sendMail({ from: this.from, to: message.to, subject: message.subject, text: message.text, html: message.html });
  }
}

/**
 * Without a mail server (development only: lib/account/config.ts refuses it in production) the
 * message is written to the server's console, code included, so the sign-up can be tried.
 */
export class ConsoleTransport implements EmailTransport {
  async send(message: OutgoingEmail): Promise<void> {
    console.log(`\n--- E-MAIL (not sent: no mail server configured) ---\nTo: ${message.to}\nSubject: ${message.subject}\n\n${message.text}\n---------------------------------------------------\n`);
  }
}

/** Keeps messages in memory, so tests can read the code that was sent. */
export class MemoryTransport implements EmailTransport {
  readonly outbox: OutgoingEmail[] = [];

  async send(message: OutgoingEmail): Promise<void> {
    this.outbox.push(message);
  }

  /** The messages sent to an address, newest first. */
  to(address: string): OutgoingEmail[] {
    return this.outbox.filter((message) => message.to.toLowerCase() === address.toLowerCase()).reverse();
  }

  /** The 6-digit code in the newest message to an address, or null. */
  lastCode(address: string): string | null {
    return /\b(\d{6})\b/.exec(this.to(address)[0]?.text ?? "")?.[1] ?? null;
  }

  clear(): void {
    this.outbox.length = 0;
  }
}

let transport: EmailTransport | undefined;

function getTransport(): EmailTransport {
  transport ??= smtpConfigured() ? new SmtpTransport() : new ConsoleTransport();
  return transport;
}

/** For tests: use this transport. Called with nothing, goes back to the normal choice. */
export function setTransportForTests(next?: EmailTransport): void {
  transport = next;
}

function masked(address: string): string {
  const [local, domain = ""] = address.split("@");
  return `${local.slice(0, 1)}***@${domain}`;
}

/**
 * Sends a message and never throws: a failure is logged, without its content, and the caller goes on.
 * If "unknown address" answered faster than "known address, mail failed", the speed would tell
 * who has an account.
 */
export async function deliver(message: OutgoingEmail): Promise<boolean> {
  try {
    await getTransport().send(message);
    return true;
  } catch (error) {
    console.error(JSON.stringify({ type: "mail", event: "send_failed", to: masked(message.to), error: error instanceof Error ? error.message : "unknown" }));
    return false;
  }
}
