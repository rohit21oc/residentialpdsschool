import 'dotenv/config';
import nodemailer, { type Transporter } from 'nodemailer';
import dns from 'dns';

// Ensure Node preferentially resolves IPv4 addresses to prevent IPv6 routing deadlocks
if (dns && typeof (dns as any).setDefaultResultOrder === 'function') {
  try {
    (dns as any).setDefaultResultOrder('ipv4first');
  } catch {
    // ignore
  }
}

export interface EmailSendOptions {
  to: string;
  subject: string;
  html: string;
  text?: string;
}

export interface EmailDispatchResult {
  success: boolean;
  provider?: string;
  messageId?: string;
  error?: string;
  diagnostic?: Record<string, any>;
  timestamp: string;
}

export type EmailProviderType =
  | 'HTTPS_RESEND'
  | 'HTTPS_BREVO'
  | 'HTTPS_SENDGRID'
  | 'HTTPS_POSTMARK'
  | 'HTTPS_MAILGUN'
  | 'SMTP_DIRECT'
  | 'RENDER_FREE_SMTP_BLOCKED'
  | 'UNCONFIGURED';

class EmailService {
  private smtpTransporter: Transporter | null = null;
  private smtpConfigured = false;
  private currentHost = 'smtp.gmail.com';
  private currentPort = 587;
  private currentUser: string | null = null;
  private currentPass: string | null = null;

  constructor() {
    this.initSmtpTransporter();
    this.logActiveConfiguration();
  }

  // --- ENVIRONMENT & RENDER DETECTION ---

  /**
   * Detects if the service is running within the Render hosting platform.
   */
  public isRenderEnvironment(): boolean {
    return Boolean(
      process.env.RENDER === 'true' ||
      process.env.RENDER_SERVICE_ID ||
      process.env.RENDER_INSTANCE_TYPE ||
      process.env.RENDER_PLAN ||
      process.env.RENDER_EXTERNAL_URL?.includes('onrender.com') ||
      process.env.RENDER_EXTERNAL_HOSTNAME?.includes('onrender.com')
    );
  }

  /**
   * Detects whether the service is running on the Render Free plan where
   * outbound SMTP ports (25, 465, 587, 2525) are strictly blocked by the firewall.
   */
  public isRenderFreePlan(): boolean {
    const instanceType = (process.env.RENDER_INSTANCE_TYPE || '').toLowerCase().trim();
    const plan = (process.env.RENDER_PLAN || '').toLowerCase().trim();

    if (instanceType === 'free' || plan === 'free') {
      return true;
    }

    // Default heuristic for Render web services when no paid instance type is set
    if (this.isRenderEnvironment() && (!instanceType || instanceType === 'free')) {
      return true;
    }

    return false;
  }

  /**
   * Identifies the primary active email provider based on configured environment variables.
   * Priority is given to HTTPS transactional APIs to prevent SMTP blocking on cloud platforms like Render.
   */
  public getActiveProvider(): {
    type: EmailProviderType;
    name: string;
    protocol: 'HTTPS' | 'SMTP' | 'NONE';
    configured: boolean;
  } {
    // 1. Resend (HTTPS API over port 443)
    if (this.getCleanEnv('RESEND_API_KEY')) {
      return {
        type: 'HTTPS_RESEND',
        name: 'Resend (HTTPS API)',
        protocol: 'HTTPS',
        configured: true,
      };
    }

    // 2. Brevo / Sendinblue (HTTPS API over port 443)
    if (this.getCleanEnv('BREVO_API_KEY') || this.getCleanEnv('SENDINBLUE_API_KEY')) {
      return {
        type: 'HTTPS_BREVO',
        name: 'Brevo / Sendinblue (HTTPS API)',
        protocol: 'HTTPS',
        configured: true,
      };
    }

    // 3. SendGrid (HTTPS API over port 443)
    if (this.getCleanEnv('SENDGRID_API_KEY')) {
      return {
        type: 'HTTPS_SENDGRID',
        name: 'SendGrid (HTTPS API)',
        protocol: 'HTTPS',
        configured: true,
      };
    }

    // 4. Postmark (HTTPS API over port 443)
    if (this.getCleanEnv('POSTMARK_SERVER_TOKEN') || this.getCleanEnv('POSTMARK_API_KEY')) {
      return {
        type: 'HTTPS_POSTMARK',
        name: 'Postmark (HTTPS API)',
        protocol: 'HTTPS',
        configured: true,
      };
    }

    // 5. Mailgun (HTTPS API over port 443)
    if (this.getCleanEnv('MAILGUN_API_KEY') && this.getCleanEnv('MAILGUN_DOMAIN')) {
      return {
        type: 'HTTPS_MAILGUN',
        name: 'Mailgun (HTTPS API)',
        protocol: 'HTTPS',
        configured: true,
      };
    }

    // 6. Direct SMTP (Only if credentials exist)
    const hasSmtpCreds = Boolean(this.currentUser && this.currentPass);
    if (hasSmtpCreds) {
      if (this.isRenderFreePlan()) {
        return {
          type: 'RENDER_FREE_SMTP_BLOCKED',
          name: 'Render Free Tier (Outbound SMTP Blocked)',
          protocol: 'NONE',
          configured: false,
        };
      }
      return {
        type: 'SMTP_DIRECT',
        name: `SMTP (${this.currentHost}:${this.currentPort})`,
        protocol: 'SMTP',
        configured: true,
      };
    }

    return {
      type: 'UNCONFIGURED',
      name: 'Unconfigured',
      protocol: 'NONE',
      configured: false,
    };
  }

  private getCleanEnv(key: string): string | null {
    const raw = (process.env[key] || '').trim();
    if (
      !raw ||
      raw.startsWith('your_') ||
      raw.startsWith('YOUR_') ||
      raw.includes('change_me') ||
      raw.includes('example') ||
      raw === 'placeholder' ||
      raw.startsWith('${') ||
      raw.startsWith('<')
    ) {
      return null;
    }
    return raw;
  }

  private cleanCredential(val: string | undefined, type: 'user' | 'pass'): string | null {
    if (!val) return null;
    const raw = val.trim();
    const upper = raw.toUpperCase();
    if (
      !raw ||
      upper === 'SMTP_USER' ||
      upper === 'GMAIL_USER' ||
      upper === 'SMTP_PASS' ||
      upper === 'GMAIL_APP_PASSWORD' ||
      upper === 'YOUR_EMAIL' ||
      upper === 'YOUR_APP_PASSWORD' ||
      upper === 'UNDEFINED' ||
      upper === 'NULL' ||
      raw.startsWith('${') ||
      raw.startsWith('<')
    ) {
      return null;
    }
    if (type === 'user') {
      if (!raw.includes('@')) return null;
      return raw.toLowerCase();
    }
    if (type === 'pass') {
      return raw.replace(/\s+/g, '');
    }
    return raw;
  }

  private cleanHost(host: string | undefined): string {
    const raw = (host || '').trim();
    if (!raw || !raw.includes('.') || raw.toUpperCase() === 'LOCALHOST') {
      return 'smtp.gmail.com';
    }
    return raw;
  }

  private cleanPort(port: string | undefined): number {
    const raw = (port || '').trim();
    const parsed = parseInt(raw, 10);
    // Never force 465. Default to standard submission port 587 (STARTTLS).
    if (!isNaN(parsed) && parsed > 0 && parsed <= 65535) {
      return parsed;
    }
    return 587;
  }

  private initSmtpTransporter() {
    const rawUser =
      process.env.GMAIL_USER ||
      process.env.SMTP_USER ||
      process.env.EMAIL_USER ||
      process.env.MAIL_USERNAME ||
      process.env.SENDER_EMAIL;
    const rawPass =
      process.env.GMAIL_APP_PASSWORD ||
      process.env.SMTP_PASS ||
      process.env.SMTP_PASSWORD ||
      process.env.EMAIL_PASS ||
      process.env.EMAIL_PASSWORD ||
      process.env.MAIL_PASSWORD;
    const rawHost = process.env.SMTP_HOST || process.env.MAIL_HOST;
    const rawPort = process.env.SMTP_PORT || process.env.MAIL_PORT;

    this.currentUser = this.cleanCredential(rawUser, 'user');
    this.currentPass = this.cleanCredential(rawPass, 'pass');
    this.currentHost = this.cleanHost(rawHost);
    this.currentPort = this.cleanPort(rawPort);

    // If running on Render Free plan, outbound SMTP connections are blocked by the platform
    if (this.isRenderFreePlan()) {
      this.smtpTransporter = null;
      this.smtpConfigured = false;
      return;
    }

    if (this.currentUser && this.currentPass) {
      const isSsl = this.currentPort === 465;
      try {
        this.smtpTransporter = nodemailer.createTransport({
          host: this.currentHost,
          port: this.currentPort,
          secure: isSsl,
          requireTLS: !isSsl,
          auth: {
            user: this.currentUser,
            pass: this.currentPass,
          },
          connectionTimeout: 5000,
          greetingTimeout: 5000,
          socketTimeout: 8000,
          tls: {
            rejectUnauthorized: false,
            minVersion: 'TLSv1.2',
          },
        } as any);
        this.smtpConfigured = true;
      } catch (err: any) {
        console.warn(`[EmailService] Failed to initialize SMTP transporter: ${err?.message}`);
        this.smtpTransporter = null;
        this.smtpConfigured = false;
      }
    } else {
      this.smtpTransporter = null;
      this.smtpConfigured = false;
    }
  }

  private logActiveConfiguration() {
    const active = this.getActiveProvider();
    const isRender = this.isRenderEnvironment();
    const isFree = this.isRenderFreePlan();

    console.log(
      `[EmailService] Initialization: Provider = ${active.name} | Protocol = ${active.protocol} | Render Environment = ${isRender} | Render Free Plan = ${isFree}`
    );

    if (isFree && active.type === 'RENDER_FREE_SMTP_BLOCKED') {
      console.warn(
        `[EmailService] [RENDER FREE TIER NOTICE] Outbound SMTP ports (25, 465, 587, 2525) are blocked on Render Free instances. To enable email delivery, add RESEND_API_KEY, BREVO_API_KEY, or SENDGRID_API_KEY to your Render environment variables.`
      );
    }
  }

  private sanitizeError(err: any): { message: string; code?: string; type: string } {
    if (!err) {
      return { message: 'Unknown email dispatch error', type: 'UNKNOWN_ERROR' };
    }
    const msg = String(err.message || err || '');
    const code = String(err.code || '');

    // Never leak passwords, tokens, or private hashes
    const sanitizedMsg = msg
      .replace(/[a-zA-Z0-9_-]{20,}/g, '***')
      .replace(/(?:pass|password|key|token)=([^\s&]+)/gi, '$1=***');

    if (code === 'ENETUNREACH' || /ENETUNREACH|EHOSTUNREACH/i.test(msg)) {
      return {
        message: 'Outbound network route unreachable (port blocked by hosting platform or firewall)',
        code: 'ENETUNREACH',
        type: 'NETWORK_PORT_BLOCKED',
      };
    }
    if (code === 'ETIMEDOUT' || /timeout|ETIMEDOUT/i.test(msg)) {
      return {
        message: 'Connection timed out',
        code: 'ETIMEDOUT',
        type: 'CONNECTION_TIMEOUT',
      };
    }
    if (code === 'ECONNREFUSED') {
      return {
        message: 'Connection refused by remote host',
        code: 'ECONNREFUSED',
        type: 'CONNECTION_REFUSED',
      };
    }

    return {
      message: sanitizedMsg || 'Email delivery failed',
      code: code || undefined,
      type: 'PROVIDER_ERROR',
    };
  }

  // --- HTTPS TRANSACTIONAL PROVIDERS ---

  /**
   * Resend HTTP API over HTTPS (port 443)
   */
  private async sendViaResend(options: EmailSendOptions, apiKey: string): Promise<EmailDispatchResult> {
    const timestamp = new Date().toISOString();
    const fromAddress =
      process.env.EMAIL_FROM ||
      (this.currentUser
        ? `Residential PDS Public School <${this.currentUser}>`
        : 'Residential PDS Public School <onboarding@resend.dev>');

    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromAddress,
          to: [options.to],
          subject: options.subject,
          html: options.html,
          text: options.text || options.html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(),
        }),
      });

      const data = (await response.json().catch(() => null)) as any;

      if (!response.ok) {
        const errorDetail = data?.message || data?.error || `HTTP status ${response.status}`;
        console.error('[EmailService] [RESEND API ERROR]', {
          status: response.status,
          error: errorDetail,
        });
        return {
          success: false,
          provider: 'HTTPS_RESEND',
          error: errorDetail,
          diagnostic: { status: response.status, data },
          timestamp,
        };
      }

      console.log(`[EmailService] [RESEND DISPATCH SUCCESS] Delivered to ${options.to} (ID: ${data?.id})`);
      return {
        success: true,
        provider: 'HTTPS_RESEND',
        messageId: data?.id,
        timestamp,
      };
    } catch (err: any) {
      const sanitized = this.sanitizeError(err);
      console.error('[EmailService] [RESEND NETWORK EXCEPTION]', sanitized);
      return {
        success: false,
        provider: 'HTTPS_RESEND',
        error: sanitized.message,
        diagnostic: sanitized,
        timestamp,
      };
    }
  }

  /**
   * Brevo (Sendinblue) HTTP API over HTTPS (port 443)
   */
  private async sendViaBrevo(options: EmailSendOptions, apiKey: string): Promise<EmailDispatchResult> {
    const timestamp = new Date().toISOString();
    const senderEmail =
      process.env.EMAIL_FROM ||
      this.currentUser ||
      'admin@residentialpdspublicschool.onrender.com';

    try {
      const response = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'api-key': apiKey,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          sender: {
            name: 'RESIDENTIAL PDS PUBLIC SCHOOL, SHEOHAR',
            email: senderEmail.includes('<')
              ? senderEmail.split('<')[1].replace('>', '').trim()
              : senderEmail,
          },
          to: [{ email: options.to }],
          subject: options.subject,
          htmlContent: options.html,
          textContent: options.text || options.html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(),
        }),
      });

      const data = (await response.json().catch(() => null)) as any;

      if (!response.ok) {
        const errorDetail = data?.message || `HTTP status ${response.status}`;
        console.error('[EmailService] [BREVO API ERROR]', {
          status: response.status,
          error: errorDetail,
        });
        return {
          success: false,
          provider: 'HTTPS_BREVO',
          error: errorDetail,
          diagnostic: { status: response.status, data },
          timestamp,
        };
      }

      console.log(`[EmailService] [BREVO DISPATCH SUCCESS] Delivered to ${options.to} (ID: ${data?.messageId})`);
      return {
        success: true,
        provider: 'HTTPS_BREVO',
        messageId: data?.messageId,
        timestamp,
      };
    } catch (err: any) {
      const sanitized = this.sanitizeError(err);
      console.error('[EmailService] [BREVO NETWORK EXCEPTION]', sanitized);
      return {
        success: false,
        provider: 'HTTPS_BREVO',
        error: sanitized.message,
        diagnostic: sanitized,
        timestamp,
      };
    }
  }

  /**
   * SendGrid HTTP API over HTTPS (port 443)
   */
  private async sendViaSendGrid(options: EmailSendOptions, apiKey: string): Promise<EmailDispatchResult> {
    const timestamp = new Date().toISOString();
    const senderEmail =
      process.env.EMAIL_FROM ||
      this.currentUser ||
      'admin@residentialpdspublicschool.onrender.com';

    try {
      const response = await fetch('https://api.sendgrid.com/v3/mail/send', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          personalizations: [{ to: [{ email: options.to }] }],
          from: {
            email: senderEmail.includes('<')
              ? senderEmail.split('<')[1].replace('>', '').trim()
              : senderEmail,
            name: 'RESIDENTIAL PDS PUBLIC SCHOOL, SHEOHAR',
          },
          subject: options.subject,
          content: [
            {
              type: 'text/html',
              value: options.html,
            },
            {
              type: 'text/plain',
              value: options.text || options.html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(),
            },
          ],
        }),
      });

      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as any;
        const errorDetail =
          data?.errors?.[0]?.message || data?.message || `HTTP status ${response.status}`;
        console.error('[EmailService] [SENDGRID API ERROR]', {
          status: response.status,
          error: errorDetail,
        });
        return {
          success: false,
          provider: 'HTTPS_SENDGRID',
          error: errorDetail,
          diagnostic: { status: response.status, data },
          timestamp,
        };
      }

      const messageId = response.headers.get('x-message-id') || undefined;
      console.log(`[EmailService] [SENDGRID DISPATCH SUCCESS] Delivered to ${options.to}`);
      return {
        success: true,
        provider: 'HTTPS_SENDGRID',
        messageId,
        timestamp,
      };
    } catch (err: any) {
      const sanitized = this.sanitizeError(err);
      console.error('[EmailService] [SENDGRID NETWORK EXCEPTION]', sanitized);
      return {
        success: false,
        provider: 'HTTPS_SENDGRID',
        error: sanitized.message,
        diagnostic: sanitized,
        timestamp,
      };
    }
  }

  /**
   * Postmark HTTP API over HTTPS (port 443)
   */
  private async sendViaPostmark(options: EmailSendOptions, token: string): Promise<EmailDispatchResult> {
    const timestamp = new Date().toISOString();
    const fromAddress =
      process.env.EMAIL_FROM ||
      this.currentUser ||
      'admin@residentialpdspublicschool.onrender.com';

    try {
      const response = await fetch('https://api.postmarkapp.com/email', {
        method: 'POST',
        headers: {
          'X-Postmark-Server-Token': token,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          From: fromAddress,
          To: options.to,
          Subject: options.subject,
          HtmlBody: options.html,
          TextBody: options.text || options.html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(),
        }),
      });

      const data = (await response.json().catch(() => null)) as any;

      if (!response.ok || (data && data.ErrorCode !== 0)) {
        const errorDetail = data?.Message || `HTTP status ${response.status}`;
        console.error('[EmailService] [POSTMARK API ERROR]', {
          status: response.status,
          error: errorDetail,
        });
        return {
          success: false,
          provider: 'HTTPS_POSTMARK',
          error: errorDetail,
          diagnostic: { status: response.status, data },
          timestamp,
        };
      }

      console.log(`[EmailService] [POSTMARK DISPATCH SUCCESS] Delivered to ${options.to} (ID: ${data?.MessageID})`);
      return {
        success: true,
        provider: 'HTTPS_POSTMARK',
        messageId: data?.MessageID,
        timestamp,
      };
    } catch (err: any) {
      const sanitized = this.sanitizeError(err);
      console.error('[EmailService] [POSTMARK NETWORK EXCEPTION]', sanitized);
      return {
        success: false,
        provider: 'HTTPS_POSTMARK',
        error: sanitized.message,
        diagnostic: sanitized,
        timestamp,
      };
    }
  }

  // --- SMTP DISPATCH (Unblocked networks only, NO forced 465, NO 465 retry loop) ---

  private async sendViaSmtp(options: EmailSendOptions): Promise<EmailDispatchResult> {
    const timestamp = new Date().toISOString();

    if (!this.smtpTransporter || !this.currentUser || !this.currentPass) {
      this.initSmtpTransporter();
    }

    if (!this.smtpTransporter || !this.currentUser || !this.currentPass) {
      return {
        success: false,
        provider: 'SMTP_DIRECT',
        error: 'SMTP credentials are not configured or transporter failed to initialize.',
        timestamp,
      };
    }

    const fromAddress =
      process.env.EMAIL_FROM ||
      `"RESIDENTIAL PDS PUBLIC SCHOOL, SHEOHAR" <${this.currentUser}>`;

    const mailPayload = {
      from: fromAddress,
      to: options.to,
      subject: options.subject,
      html: options.html,
      text: options.text || options.html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(),
      headers: {
        'X-Priority': '1',
        'X-MSMail-Priority': 'High',
        Importance: 'high',
      },
    };

    try {
      console.log(
        `[EmailService] [SMTP SENDING] Dispatching to ${options.to} via ${this.currentHost}:${this.currentPort}...`
      );
      const info = await this.smtpTransporter.sendMail(mailPayload);
      console.log(
        `[EmailService] [SMTP SUCCESS] Delivered to ${options.to} via ${this.currentHost}:${this.currentPort} (Message ID: ${info.messageId})`
      );
      return {
        success: true,
        provider: 'SMTP_DIRECT',
        messageId: info.messageId,
        timestamp,
      };
    } catch (err: any) {
      const sanitized = this.sanitizeError(err);
      console.error(
        `[EmailService] [SMTP ERROR] Failed to deliver email to ${options.to} via ${this.currentHost}:${this.currentPort}: ${sanitized.message}`,
        {
          code: sanitized.code,
          type: sanitized.type,
        }
      );

      // Do NOT retry port 465 if connection fails or is blocked
      return {
        success: false,
        provider: 'SMTP_DIRECT',
        error: sanitized.message,
        diagnostic: sanitized,
        timestamp,
      };
    }
  }

  // --- CORE SEND EMAIL DISPATCHER ---

  public async sendEmail(options: EmailSendOptions): Promise<EmailDispatchResult> {
    const timestamp = new Date().toISOString();

    // 1. Resend
    const resendKey = this.getCleanEnv('RESEND_API_KEY');
    if (resendKey) {
      return this.sendViaResend(options, resendKey);
    }

    // 2. Brevo (Sendinblue)
    const brevoKey = this.getCleanEnv('BREVO_API_KEY') || this.getCleanEnv('SENDINBLUE_API_KEY');
    if (brevoKey) {
      return this.sendViaBrevo(options, brevoKey);
    }

    // 3. SendGrid
    const sendGridKey = this.getCleanEnv('SENDGRID_API_KEY');
    if (sendGridKey) {
      return this.sendViaSendGrid(options, sendGridKey);
    }

    // 4. Postmark
    const postmarkToken = this.getCleanEnv('POSTMARK_SERVER_TOKEN') || this.getCleanEnv('POSTMARK_API_KEY');
    if (postmarkToken) {
      return this.sendViaPostmark(options, postmarkToken);
    }

    // 5. Render Free Plan Check:
    // If running on Render Free plan without an HTTPS API key, do NOT attempt direct SMTP
    // (which triggers connect ENETUNREACH ...:465 / 587).
    if (this.isRenderFreePlan()) {
      console.error(
        `[EmailService] [RENDER FREE SMTP BLOCKED] Cannot send email to ${options.to}: Outbound SMTP connections (ports 25, 465, 587, 2525) are blocked on Render Free instances. Add RESEND_API_KEY, BREVO_API_KEY, or SENDGRID_API_KEY in Render Environment variables to enable HTTPS delivery.`
      );
      return {
        success: false,
        provider: 'RENDER_FREE_SMTP_BLOCKED',
        error:
          'Outbound SMTP is blocked on the Render Free plan. Configure RESEND_API_KEY, BREVO_API_KEY, or SENDGRID_API_KEY in Render environment variables for HTTPS email delivery.',
        diagnostic: {
          renderEnvironment: true,
          renderFreeTier: true,
          outboundSmtpBlocked: true,
          solution:
            'Set RESEND_API_KEY, BREVO_API_KEY, or SENDGRID_API_KEY in Render environment variables.',
        },
        timestamp,
      };
    }

    // 6. Direct SMTP (only on unblocked networks / paid plans)
    if (this.currentUser && this.currentPass) {
      return this.sendViaSmtp(options);
    }

    // 7. Unconfigured
    console.error(
      `[EmailService] [UNCONFIGURED] Cannot send email to ${options.to}: No HTTPS email provider (RESEND_API_KEY, BREVO_API_KEY, SENDGRID_API_KEY) or SMTP credentials configured.`
    );
    return {
      success: false,
      provider: 'UNCONFIGURED',
      error: 'No email service credentials configured on the server.',
      timestamp,
    };
  }

  // --- DIAGNOSTICS & AUDIT ---

  public getStatus() {
    const active = this.getActiveProvider();
    return {
      configured: active.configured,
      provider: active.name,
      protocol: active.protocol,
      renderEnvironment: this.isRenderEnvironment(),
      renderFreePlan: this.isRenderFreePlan(),
      outboundSmtpBlockedOnPlan: this.isRenderFreePlan(),
      sender: process.env.EMAIL_FROM || this.currentUser || 'no-reply@residentialpdspublicschool.onrender.com',
      smtpHost: this.currentHost,
      smtpPort: this.currentPort,
    };
  }

  public getEnvironmentAudit() {
    const inspectVar = (key: string) => {
      const val = process.env[key];
      if (!val) {
        return { set: false, length: 0, status: 'NOT_SET' };
      }
      const trimmed = val.trim();
      const isPlaceholder =
        trimmed.startsWith('your_') ||
        trimmed.startsWith('YOUR_') ||
        trimmed.includes('example.com') ||
        trimmed.includes('change_me') ||
        trimmed === 'placeholder';
      return {
        set: true,
        length: trimmed.length,
        status: isPlaceholder ? 'PLACEHOLDER' : 'CONFIGURED',
        preview: `*** (${trimmed.length} chars)`,
      };
    };

    return {
      activeProvider: this.getActiveProvider().name,
      renderEnvironment: this.isRenderEnvironment(),
      renderFreePlan: this.isRenderFreePlan(),
      outboundSmtpBlocked: this.isRenderFreePlan(),
      RESEND_API_KEY: inspectVar('RESEND_API_KEY'),
      BREVO_API_KEY: inspectVar('BREVO_API_KEY'),
      SENDGRID_API_KEY: inspectVar('SENDGRID_API_KEY'),
      POSTMARK_SERVER_TOKEN: inspectVar('POSTMARK_SERVER_TOKEN'),
      GMAIL_USER: inspectVar('GMAIL_USER'),
      GMAIL_APP_PASSWORD: inspectVar('GMAIL_APP_PASSWORD'),
      SMTP_HOST: inspectVar('SMTP_HOST'),
      SMTP_PORT: inspectVar('SMTP_PORT'),
      EMAIL_FROM: inspectVar('EMAIL_FROM'),
    };
  }

  public async verifyActiveTransporter(): Promise<{
    success: boolean;
    config: {
      provider: string;
      protocol: string;
      renderEnvironment: boolean;
      renderFreePlan: boolean;
      outboundSmtpBlocked: boolean;
    };
    error?: {
      type: string;
      message: string;
    };
    elapsedMs: number;
  }> {
    const start = Date.now();
    const active = this.getActiveProvider();

    const config = {
      provider: active.name,
      protocol: active.protocol,
      renderEnvironment: this.isRenderEnvironment(),
      renderFreePlan: this.isRenderFreePlan(),
      outboundSmtpBlocked: this.isRenderFreePlan(),
    };

    if (active.protocol === 'HTTPS') {
      return {
        success: true,
        config,
        elapsedMs: Date.now() - start,
      };
    }

    if (this.isRenderFreePlan()) {
      return {
        success: false,
        config,
        error: {
          type: 'RENDER_FREE_SMTP_BLOCKED',
          message:
            'Render Free plan blocks outbound SMTP connections. Please configure RESEND_API_KEY, BREVO_API_KEY, or SENDGRID_API_KEY in Render environment settings.',
        },
        elapsedMs: Date.now() - start,
      };
    }

    if (this.smtpTransporter && this.currentUser && this.currentPass) {
      try {
        await this.smtpTransporter.verify();
        return {
          success: true,
          config,
          elapsedMs: Date.now() - start,
        };
      } catch (err: any) {
        const sanitized = this.sanitizeError(err);
        return {
          success: false,
          config,
          error: {
            type: sanitized.type,
            message: sanitized.message,
          },
          elapsedMs: Date.now() - start,
        };
      }
    }

    return {
      success: false,
      config,
      error: {
        type: 'MISSING_CREDENTIALS',
        message: 'No transactional HTTPS API key or SMTP credentials configured.',
      },
      elapsedMs: Date.now() - start,
    };
  }

  // ==========================================
  // EMAIL TEMPLATES
  // ==========================================

  /**
   * Template: Password Reset Request HTML Email
   * RESIDENTIAL PDS PUBLIC SCHOOL, SHEOHAR
   */
  public async sendPasswordResetEmail(params: {
    to: string;
    userName: string;
    resetUrl: string;
    schoolName?: string;
    expiresInMinutes?: number;
  }): Promise<EmailDispatchResult> {
    const {
      to,
      userName,
      resetUrl,
      schoolName = 'RESIDENTIAL PDS PUBLIC SCHOOL, SHEOHAR',
      expiresInMinutes = 15,
    } = params;

    const subject = `Password Reset Request - ${schoolName}`;

    const html = `<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
<html xmlns="http://www.w3.org/1999/xhtml">
<head>
  <meta http-equiv="Content-Type" content="text/html; charset=UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0"/>
  <title>${subject}</title>
  <style type="text/css">
    body { margin: 0; padding: 0; background-color: #f1f5f9; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; -webkit-font-smoothing: antialiased; }
    table { border-collapse: collapse; }
    td { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; }
    a { color: #2563eb; }
  </style>
</head>
<body style="margin: 0; padding: 24px 10px; background-color: #f1f5f9; color: #1e293b;">
  <table border="0" cellpadding="0" cellspacing="0" width="100%" style="table-layout: fixed;">
    <tr>
      <td align="center">
        <table border="0" cellpadding="0" cellspacing="0" width="100%" style="max-width: 600px; background-color: #ffffff; border-radius: 12px; overflow: hidden; border: 1px solid #e2e8f0; box-shadow: 0 4px 14px rgba(0,0,0,0.06);">
          <!-- Header -->
          <tr>
            <td align="center" style="background-color: #1e3a8a; padding: 28px 24px; color: #ffffff;">
              <h1 style="margin: 0; font-size: 19px; font-weight: 800; letter-spacing: 0.5px; text-transform: uppercase; color: #ffffff; line-height: 1.3;">${schoolName}</h1>
              <p style="margin: 6px 0 0 0; font-size: 13px; color: #93c5fd; font-weight: 500;">School Management Portal</p>
            </td>
          </tr>
          
          <!-- Content Body -->
          <tr>
            <td style="padding: 32px 28px; color: #334155; font-size: 14px; line-height: 1.6;">
              <h2 style="margin: 0 0 16px 0; font-size: 18px; font-weight: 700; color: #0f172a; text-align: center;">Password Reset Request</h2>
              
              <p style="margin: 0 0 14px 0; font-size: 15px; color: #0f172a; font-weight: 600;">Hello ${userName},</p>
              
              <p style="margin: 0 0 18px 0; color: #334155;">We received a request to reset your School Management Portal password.</p>
              
              <p style="margin: 0 0 20px 0; color: #334155; font-weight: 500;">Click the button below to create a new password:</p>
              
              <!-- CTA Button -->
              <table border="0" cellpadding="0" cellspacing="0" width="100%" style="margin: 26px 0 24px 0;">
                <tr>
                  <td align="center">
                    <table border="0" cellpadding="0" cellspacing="0">
                      <tr>
                        <td align="center" style="border-radius: 8px; background-color: #2563eb;">
                          <a href="${resetUrl}" target="_blank" rel="noopener noreferrer" style="display: inline-block; padding: 14px 38px; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; font-size: 15px; font-weight: bold; color: #ffffff; text-decoration: none; border-radius: 8px; letter-spacing: 0.5px;">RESET PASSWORD</a>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>

              <!-- Fallback text link below button -->
              <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 14px 16px; margin: 24px 0; font-size: 12px; color: #475569; word-break: break-all;">
                <p style="margin: 0 0 6px 0; font-weight: 600; color: #1e293b;">If the button above does not work, copy and paste this link into your browser:</p>
                <a href="${resetUrl}" target="_blank" rel="noopener noreferrer" style="color: #2563eb; text-decoration: underline; font-family: monospace;">${resetUrl}</a>
              </div>

              <!-- Reset link expiration & Single-use notice -->
              <div style="background-color: #fefce8; border-left: 4px solid #eab308; padding: 14px 16px; border-radius: 0 8px 8px 0; margin: 22px 0; font-size: 13px; color: #854d0e;">
                <p style="margin: 0 0 6px 0;"><strong>Reset link expiration:</strong> Valid for <strong>${expiresInMinutes} minutes</strong>.</p>
                <p style="margin: 0;"><strong>Single-use security:</strong> This link can only be used once to set a new password.</p>
              </div>

              <!-- Security warning -->
              <p style="margin: 20px 0 0 0; font-size: 13px; color: #64748b; line-height: 1.5;">
                <strong>Security Notice:</strong> If you did not request this password reset, you can safely ignore this email. Your current password remains unchanged and secure.
              </p>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td align="center" style="background-color: #f8fafc; border-top: 1px solid #e2e8f0; padding: 22px 28px; font-size: 12px; color: #64748b; line-height: 1.6;">
              &copy; ${new Date().getFullYear()} <strong>${schoolName}</strong>. All rights reserved.<br />
              Official School Management Portal &bull; Automated Security Notification &bull; Do not reply to this email.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`.trim();

    const text = `
${schoolName}
Password Reset Request

Hello ${userName},

We received a request to reset your School Management Portal password.

Click the link below to create a new password:
${resetUrl}

Reset link expiration: Valid for ${expiresInMinutes} minutes
Single-use security: This link can only be used once.

Security Notice: If you did not request this password reset, please ignore this message.

${schoolName}
School Management Portal
    `.trim();

    return this.sendEmail({
      to,
      subject,
      html,
      text,
    });
  }

  /**
   * Template: Password Reset Confirmation HTML Email
   */
  public async sendPasswordChangedConfirmation(params: {
    to: string;
    userName: string;
    identifier: string;
    schoolName: string;
    portalUrl: string;
  }): Promise<EmailDispatchResult> {
    const { to, userName, identifier, schoolName, portalUrl } = params;

    const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f1f5f9; margin: 0; padding: 24px; color: #1e293b; }
    .container { max-width: 580px; margin: 0 auto; background: #ffffff; border-radius: 16px; overflow: hidden; border: 1px solid #e2e8f0; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.05); }
    .header { background: linear-gradient(135deg, #059669 0%, #047857 100%); padding: 32px 24px; text-align: center; color: #ffffff; }
    .header h1 { margin: 0; font-size: 20px; font-weight: 700; }
    .content { padding: 32px 28px; line-height: 1.6; font-size: 14px; }
    .badge-success { background: #d1fae5; color: #065f46; padding: 8px 16px; border-radius: 20px; font-weight: 700; font-size: 13px; display: inline-block; margin-bottom: 16px; }
    .cta-btn { display: inline-block; background: #059669; color: #ffffff !important; text-decoration: none; padding: 12px 28px; border-radius: 10px; font-weight: 600; font-size: 14px; margin-top: 16px; }
    .details-table { width: 100%; border-collapse: collapse; margin: 16px 0; background: #f8fafc; border-radius: 8px; overflow: hidden; }
    .details-table td { padding: 10px 14px; border-bottom: 1px solid #e2e8f0; font-size: 13px; }
    .details-table td:first-child { color: #64748b; width: 40%; font-weight: 600; }
    .security-notice { background: #fffbeb; border-left: 4px solid #f59e0b; padding: 14px; border-radius: 6px; font-size: 12px; color: #92400e; margin-top: 24px; }
    .footer { background: #f8fafc; padding: 20px 28px; font-size: 12px; color: #64748b; text-align: center; border-top: 1px solid #e2e8f0; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>${schoolName}</h1>
      <p style="margin: 6px 0 0 0; opacity: 0.95; font-size: 13px;">School Management Portal</p>
    </div>
    <div class="content">
      <div class="badge-success">&#10003; Your password has been successfully updated.</div>
      <p>Hello <strong>${userName}</strong>,</p>
      <p style="font-size: 15px; color: #065f46; font-weight: 600;">
        Your password has been successfully updated.
      </p>
      <p>
        You can now use your new password to securely sign in to the <strong>${schoolName}</strong> ERP Portal.
      </p>
      
      <table class="details-table">
        <tr><td>Account User</td><td><strong>${userName}</strong></td></tr>
        <tr><td>Login ID</td><td><strong style="font-family: monospace;">${identifier}</strong></td></tr>
        <tr><td>Updated On</td><td>${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST</td></tr>
        <tr><td>Account Status</td><td><span style="color: #059669; font-weight: 700;">Active</span></td></tr>
      </table>

      <p style="text-align: center; margin: 24px 0;">
        <a href="${portalUrl}" class="cta-btn" target="_blank">Sign In to Portal &rarr;</a>
      </p>

      <div class="security-notice">
        <strong>Important Security Notice:</strong> If you did NOT initiate this password change, please contact the school administration immediately.
      </div>
    </div>
    <div class="footer">
      &copy; ${new Date().getFullYear()} ${schoolName}. All rights reserved.<br>
      Automated Security Alert &bull; Do not reply to this email.
    </div>
  </div>
</body>
</html>`;

    const text = `
${schoolName}
School Management Portal

Your password has been successfully updated.

Hello ${userName},

Your password has been successfully updated for your ${schoolName} portal account.

Account: ${userName}
Login ID: ${identifier}
Updated On: ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST
Status: Active

You can now log in with your new password:
${portalUrl}

Security Notice: If you did not initiate this change, please contact school administration immediately.
    `.trim();

    return this.sendEmail({
      to,
      subject: `[${schoolName}] Security Notice: Your password has been successfully updated`,
      html,
      text,
    });
  }

  /**
   * Template: Official Staff Registration & Account Credentials Welcome Email
   * RESIDENTIAL PDS PUBLIC SCHOOL, SHEOHAR
   */
  public async sendStaffWelcomeCredentialsEmail(params: {
    to: string;
    staffName: string;
    employeeId: string;
    portalUserId: string;
    roleName: string;
    temporaryPassword: string;
    portalUrl: string;
    schoolName?: string;
  }): Promise<EmailDispatchResult> {
    const {
      to,
      staffName,
      employeeId,
      portalUserId,
      roleName,
      temporaryPassword,
      portalUrl,
      schoolName = 'RESIDENTIAL PDS PUBLIC SCHOOL, SHEOHAR',
    } = params;

    const subject = `[${schoolName}] Welcome to Residential PDS Public School - Your Staff Portal Credentials`;

    const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${subject}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f8fafc; margin: 0; padding: 24px; color: #1e293b; }
    .container { max-width: 600px; margin: 0 auto; background: #ffffff; border-radius: 16px; overflow: hidden; border: 1px solid #e2e8f0; box-shadow: 0 4px 12px rgba(0,0,0,0.06); }
    .header { background: linear-gradient(135deg, #1e3a8a 0%, #1e40af 100%); padding: 32px 24px; text-align: center; color: #ffffff; }
    .header h1 { margin: 0; font-size: 18px; font-weight: 800; letter-spacing: 0.5px; text-transform: uppercase; }
    .header p { margin: 6px 0 0 0; font-size: 13px; opacity: 0.95; font-weight: 500; }
    .content { padding: 32px 28px; line-height: 1.6; font-size: 14px; color: #334155; }
    .greeting { font-size: 16px; font-weight: 700; color: #0f172a; margin-bottom: 14px; }
    .intro { margin-bottom: 20px; font-size: 14px; }
    .credentials-card { background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 12px; padding: 20px; margin: 20px 0; }
    .cta-container { text-align: center; margin: 26px 0; }
    .cta-btn { display: inline-block; background-color: #2563eb; color: #ffffff !important; text-decoration: none; padding: 14px 36px; border-radius: 10px; font-weight: 700; font-size: 15px; box-shadow: 0 2px 8px rgba(37,99,235,0.3); }
    .security-box { background: #eff6ff; border-left: 4px solid #3b82f6; padding: 14px 16px; border-radius: 0 8px 8px 0; font-size: 13px; margin: 20px 0; color: #1e40af; line-height: 1.5; }
    .footer { background: #f8fafc; padding: 20px 28px; font-size: 12px; color: #64748b; text-align: center; border-top: 1px solid #e2e8f0; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>${schoolName}</h1>
      <p>Official Faculty & Staff Management Portal</p>
    </div>
    <div class="content">
      <div class="greeting">Welcome to Residential PDS Public School, Sheohar</div>
      <p class="intro">Dear <strong>${staffName}</strong>,</p>
      <p>Your staff portal account has been successfully created.</p>

      <div class="credentials-card">
        <table style="width: 100%; border-collapse: collapse;">
          <tr>
            <td style="padding: 8px 0; color: #64748b; font-weight: 600; width: 40%;">Employee ID:</td>
            <td style="padding: 8px 0; text-align: right; font-family: monospace; font-weight: bold; font-size: 15px; color: #0f172a;">${employeeId}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; color: #64748b; font-weight: 600;">User ID:</td>
            <td style="padding: 8px 0; text-align: right; font-family: monospace; font-weight: bold; font-size: 15px; color: #0f172a;">${portalUserId}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; color: #64748b; font-weight: 600;">Role:</td>
            <td style="padding: 8px 0; text-align: right; font-weight: bold; color: #1e3a8a;">[${roleName}]</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; color: #64748b; font-weight: 600;">Initial Password:</td>
            <td style="padding: 8px 0; text-align: right;"><strong style="font-family: monospace; font-size: 15px; background: #fef08a; color: #854d0e; padding: 3px 8px; border-radius: 6px; letter-spacing: 1px;">${temporaryPassword}</strong></td>
          </tr>
          <tr>
            <td style="padding: 8px 0; color: #64748b; font-weight: 600;">Login URL:</td>
            <td style="padding: 8px 0; text-align: right;"><a href="${portalUrl}" style="color: #2563eb; text-decoration: underline; font-size: 13px;">${portalUrl}</a></td>
          </tr>
        </table>
      </div>

      <div class="cta-container">
        <a href="${portalUrl}" class="cta-btn" target="_blank" rel="noopener noreferrer">Log In to Portal &rarr;</a>
      </div>

      <div class="security-box">
        <strong>Security Notice:</strong> Please log in and change your password after your first successful login.
      </div>

      <p style="margin-top: 24px; font-size: 13px; color: #475569;">
        Regards,<br>
        <strong>${schoolName}</strong>
      </p>
    </div>
    <div class="footer">
      &copy; ${new Date().getFullYear()} ${schoolName}. All rights reserved.<br>
      Automated credential dispatch &bull; Please do not reply directly to this email.
    </div>
  </div>
</body>
</html>`.trim();

    const text = `
Welcome to Residential PDS Public School, Sheohar

Dear ${staffName},

Your staff portal account has been successfully created.

Employee ID: ${employeeId}
User ID: ${portalUserId}
Role: [${roleName}]
Initial Password: ${temporaryPassword}
Login URL: ${portalUrl}

Please log in and change your password after your first successful login.

Regards,
${schoolName}
    `.trim();

    return this.sendEmail({
      to,
      subject,
      html,
      text,
    });
  }

  /**
   * Template: Account Created Welcome Email
   */
  public async sendAccountWelcomeEmail(params: {
    to: string;
    userName: string;
    roleName: string;
    identifier: string;
    temporaryPassword?: string;
    portalUrl: string;
    schoolName: string;
    instructions?: string;
  }): Promise<EmailDispatchResult> {
    const { to, userName, roleName, identifier, temporaryPassword, portalUrl, schoolName, instructions } = params;

    const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f1f5f9; margin: 0; padding: 24px; color: #1e293b; }
    .container { max-width: 580px; margin: 0 auto; background: #ffffff; border-radius: 16px; overflow: hidden; border: 1px solid #e2e8f0; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.05); }
    .header { background: linear-gradient(135deg, #1e3a8a 0%, #3b82f6 100%); padding: 32px 24px; text-align: center; color: #ffffff; }
    .header h1 { margin: 0; font-size: 20px; font-weight: 700; }
    .content { padding: 32px 28px; line-height: 1.6; font-size: 14px; }
    .cred-box { background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 12px; padding: 20px; margin: 20px 0; }
    .cta-btn { display: inline-block; background: #1e3a8a; color: #ffffff !important; text-decoration: none; padding: 12px 28px; border-radius: 10px; font-weight: 600; font-size: 14px; margin-top: 16px; }
    .footer { background: #f8fafc; padding: 20px 28px; font-size: 12px; color: #64748b; text-align: center; border-top: 1px solid #e2e8f0; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>${schoolName}</h1>
      <p>Welcome to the School ERP Portal</p>
    </div>
    <div class="content">
      <p>Dear <strong>${userName}</strong>,</p>
      <p>Your institutional portal account as <strong>${roleName}</strong> has been successfully provisioned.</p>
      
      <div class="cred-box">
        <table style="width: 100%; border-collapse: collapse;">
          <tr>
            <td style="padding: 6px 0; color: #64748b;">Portal Address:</td>
            <td style="padding: 6px 0; text-align: right;"><a href="${portalUrl}" style="color: #2563eb; text-decoration: none; font-weight: 600;">Open Portal</a></td>
          </tr>
          <tr>
            <td style="padding: 6px 0; color: #64748b;">User / Login ID:</td>
            <td style="padding: 6px 0; text-align: right;"><strong style="font-family: monospace; font-size: 14px; background: #e2e8f0; padding: 2px 6px; border-radius: 4px;">${identifier}</strong></td>
          </tr>
          ${
            temporaryPassword
              ? `
          <tr>
            <td style="padding: 6px 0; color: #64748b;">Initial Password:</td>
            <td style="padding: 6px 0; text-align: right;"><strong style="font-family: monospace; font-size: 14px; background: #fef08a; color: #854d0e; padding: 2px 6px; border-radius: 4px;">${temporaryPassword}</strong></td>
          </tr>`
              : ''
          }
          <tr>
            <td style="padding: 6px 0; color: #64748b;">Assigned Role:</td>
            <td style="padding: 6px 0; text-align: right;"><strong>${roleName}</strong></td>
          </tr>
        </table>
      </div>

      ${instructions ? `<p style="font-size: 13px; color: #475569; background: #f8fafc; padding: 12px; border-radius: 8px;">${instructions}</p>` : ''}

      <p style="text-align: center; margin: 20px 0;">
        <a href="${portalUrl}" class="cta-btn" target="_blank">Access School Portal &rarr;</a>
      </p>
    </div>
    <div class="footer">
      &copy; ${new Date().getFullYear()} ${schoolName}. All rights reserved.
    </div>
  </div>
</body>
</html>`;

    return this.sendEmail({
      to,
      subject: `[${schoolName}] Welcome! Your Portal Login Details (${identifier})`,
      html,
    });
  }

  /**
   * Template: Temporary Password Reset Email
   */
  public async sendTemporaryPasswordEmail(params: {
    to: string;
    userName: string;
    roleName: string;
    identifier: string;
    temporaryPassword: string;
    portalUrl: string;
    schoolName: string;
  }): Promise<EmailDispatchResult> {
    const { to, userName, roleName, identifier, temporaryPassword, portalUrl, schoolName } = params;

    const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f1f5f9; margin: 0; padding: 24px; color: #1e293b; }
    .container { max-width: 580px; margin: 0 auto; background: #ffffff; border-radius: 16px; overflow: hidden; border: 1px solid #e2e8f0; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.05); }
    .header { background: linear-gradient(135deg, #4338ca 0%, #3730a3 100%); padding: 32px 24px; text-align: center; color: #ffffff; }
    .header h1 { margin: 0; font-size: 20px; font-weight: 700; }
    .content { padding: 32px 28px; line-height: 1.6; font-size: 14px; }
    .temp-box { background: #fefce8; border: 2px dashed #ca8a04; border-radius: 12px; padding: 20px; text-align: center; margin: 20px 0; }
    .temp-pass { font-family: monospace; font-size: 24px; font-weight: 700; color: #854d0e; letter-spacing: 2px; }
    .cta-btn { display: inline-block; background: #4338ca; color: #ffffff !important; text-decoration: none; padding: 12px 28px; border-radius: 10px; font-weight: 600; font-size: 14px; margin-top: 16px; }
    .details-table { width: 100%; border-collapse: collapse; margin: 16px 0; background: #f8fafc; border-radius: 8px; overflow: hidden; }
    .details-table td { padding: 10px 14px; border-bottom: 1px solid #e2e8f0; font-size: 13px; }
    .details-table td:first-child { color: #64748b; width: 40%; font-weight: 600; }
    .footer { background: #f8fafc; padding: 20px 28px; font-size: 12px; color: #64748b; text-align: center; border-top: 1px solid #e2e8f0; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>${schoolName}</h1>
      <p>Administrative Password Reset</p>
    </div>
    <div class="content">
      <p>Hello <strong>${userName}</strong>,</p>
      <p>A new temporary password has been issued for your account.</p>
      
      <table class="details-table">
        <tr><td>User Name</td><td><strong>${userName}</strong></td></tr>
        <tr><td>Role</td><td><strong>${roleName}</strong></td></tr>
        <tr><td>Login User ID</td><td><strong style="font-family: monospace;">${identifier}</strong></td></tr>
        <tr><td>Issued Time</td><td>${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST</td></tr>
      </table>

      <div class="temp-box">
        <div style="font-size: 12px; font-weight: 600; text-transform: uppercase; color: #854d0e; margin-bottom: 6px;">Your Temporary Password</div>
        <div class="temp-pass">${temporaryPassword}</div>
        <p style="font-size: 12px; color: #713f12; margin: 8px 0 0 0;">Use this password to log in immediately.</p>
      </div>

      <p style="text-align: center; margin: 20px 0;">
        <a href="${portalUrl}" class="cta-btn" target="_blank">Sign In Now &rarr;</a>
      </p>
    </div>
    <div class="footer">
      &copy; ${new Date().getFullYear()} ${schoolName}. All rights reserved.
    </div>
  </div>
</body>
</html>`;

    return this.sendEmail({
      to,
      subject: `[${schoolName}] Temporary Password Generated for Your Account`,
      html,
    });
  }
}

export const emailService = new EmailService();
