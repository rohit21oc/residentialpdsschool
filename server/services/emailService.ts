import 'dotenv/config';
import nodemailer, { type Transporter } from 'nodemailer';
import dns from 'dns';

// Ensure Node preferentially resolves IPv4 addresses to prevent ENETUNREACH on Cloud hosts/Docker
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
  messageId?: string;
  error?: string;
  diagnostic?: Record<string, any>;
  mocked?: boolean;
  previewOtp?: string;
  timestamp: string;
}

class EmailService {
  private primaryTransporter: Transporter | null = null;
  private fallbackTransporter: Transporter | null = null;
  private isConfigured = false;
  private currentHost: string = 'smtp.gmail.com';
  private currentPort: number = 587;
  private currentUser: string | null = null;
  private currentPass: string | null = null;

  constructor() {
    this.initTransporter();
  }

  /**
   * Custom IPv4-preferring DNS lookup callback for net/tls socket connections.
   * Prevents IPv6 resolution hangs on cloud containers/hosts lacking IPv6 routing.
   */
  private static ipv4Lookup(hostname: string, options: any, callback: any) {
    if (typeof options === 'function') {
      callback = options;
      options = {};
    }
    return dns.lookup(hostname, { ...options, family: 4 }, callback);
  }

  /**
   * Sanitizes host to prevent placeholder crashes or invalid domain resolutions.
   */
  private cleanHost(host: string | undefined): string {
    const raw = (host || '').trim();
    const upper = raw.toUpperCase();
    const isInvalid =
      !raw ||
      upper === 'SMTP_HOST' ||
      upper === 'YOUR_SMTP_HOST' ||
      upper === 'HOST' ||
      upper === 'LOCALHOST' ||
      upper === 'UNDEFINED' ||
      upper === 'NULL' ||
      raw.startsWith('${') ||
      raw.startsWith('<') ||
      !raw.includes('.');

    if (isInvalid) {
      return 'smtp.gmail.com';
    }
    return raw;
  }

  /**
   * Sanitizes port to prevent invalid integer parsing.
   * Defaults to 587 (standard submission with STARTTLS for Gmail).
   */
  private cleanPort(port: string | undefined, host: string): number {
    const raw = (port || '').trim();
    const parsed = parseInt(raw, 10);
    if (!isNaN(parsed) && parsed > 0 && parsed <= 65535) {
      return parsed;
    }
    return 587;
  }

  /**
   * Sanitizes username and password to prevent dummy placeholder strings or space-formatting issues.
   */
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
      // Google App Passwords are 16 chars generated in 4 blocks (e.g. 'abcd efgh ijkl mnop')
      // Strip all whitespace to ensure valid SMTP authentication
      return raw.replace(/\s+/g, '');
    }
    return raw;
  }

  private buildTransporter(port: number, secure: boolean): Transporter | null {
    if (!this.currentUser || !this.currentPass) return null;
    try {
      return nodemailer.createTransport({
        host: this.currentHost,
        port,
        secure, // true for 465 (SMTPS direct SSL), false for 587 (STARTTLS)
        requireTLS: !secure,
        lookup: EmailService.ipv4Lookup,
        pool: true, // Reuse authenticated connections for fast sub-second/2-second dispatch
        maxConnections: 3,
        maxMessages: 100,
        rateDelta: 1000,
        rateLimit: 5,
        auth: {
          user: this.currentUser,
          pass: this.currentPass,
        },
        tls: {
          rejectUnauthorized: false,
          minVersion: 'TLSv1.2',
        },
        connectionTimeout: 4500, // 4.5s connection timeout for fast failover
        greetingTimeout: 4500,   // 4.5s greeting timeout
        socketTimeout: 6000,     // 6s socket timeout
      } as any);
    } catch (err: any) {
      console.warn(`[EmailService] Failed to construct transporter for port ${port}:`, err?.message);
      return null;
    }
  }

  private initTransporter() {
    const rawUser =
      process.env.GMAIL_USER ||
      process.env.SMTP_USER ||
      process.env.EMAIL_USER ||
      process.env.MAIL_USERNAME ||
      process.env.SENDER_EMAIL ||
      process.env.SPRING_MAIL_USERNAME;
    const rawPass =
      process.env.GMAIL_APP_PASSWORD ||
      process.env.SMTP_PASS ||
      process.env.SMTP_PASSWORD ||
      process.env.EMAIL_PASS ||
      process.env.EMAIL_PASSWORD ||
      process.env.MAIL_PASSWORD ||
      process.env.SPRING_MAIL_PASSWORD;
    const rawHost =
      process.env.SMTP_HOST ||
      process.env.MAIL_HOST ||
      process.env.SPRING_MAIL_HOST;
    const rawPort =
      process.env.SMTP_PORT ||
      process.env.MAIL_PORT ||
      process.env.SPRING_MAIL_PORT;

    const gmailUser = this.cleanCredential(rawUser, 'user');
    const gmailPass = this.cleanCredential(rawPass, 'pass');
    const smtpHost = this.cleanHost(rawHost);

    // For Gmail SMTP, port 465 direct SSL is twice as fast as 587 (no STARTTLS roundtrips)
    // If SMTP_PORT is explicitly 465 or default, use 465 as primary and 587 as fallback.
    const requestedPort = this.cleanPort(rawPort, smtpHost);
    let primaryPort = requestedPort;
    let fallbackPort = primaryPort === 465 ? 587 : 465;

    // Optimize for Gmail: prefer 465 as primary if host is smtp.gmail.com
    if (smtpHost === 'smtp.gmail.com' && (!rawPort || rawPort === '465' || rawPort === '587')) {
      primaryPort = 465;
      fallbackPort = 587;
    }

    this.currentUser = gmailUser;
    this.currentPass = gmailPass;
    this.currentHost = smtpHost;
    this.currentPort = primaryPort;

    if (gmailUser && gmailPass) {
      const isPrimarySsl = primaryPort === 465;
      const isFallbackSsl = fallbackPort === 465;

      this.primaryTransporter = this.buildTransporter(primaryPort, isPrimarySsl);
      this.fallbackTransporter = this.buildTransporter(fallbackPort, isFallbackSsl);

      this.isConfigured = Boolean(this.primaryTransporter || this.fallbackTransporter);
      console.log(
        `[EmailService] Production Gmail SMTP initialized (User: ${gmailUser}, Host: ${smtpHost}, Primary Port: ${primaryPort} [${isPrimarySsl ? 'SSL' : 'STARTTLS'}], Fallover Port: ${fallbackPort})`
      );
    } else {
      console.warn(
        '[EmailService] Gmail SMTP credentials (GMAIL_USER, GMAIL_APP_PASSWORD) not configured or using placeholders.'
      );
      this.primaryTransporter = null;
      this.fallbackTransporter = null;
      this.isConfigured = false;
    }
  }

  public getStatus() {
    return {
      configured: this.isConfigured,
      service: this.currentHost === 'smtp.gmail.com' ? 'Gmail SMTP' : `Custom SMTP (${this.currentHost})`,
      sender: process.env.EMAIL_FROM || this.currentUser || 'no-reply@pradnyaschool.edu.in',
      host: this.currentHost,
      port: this.currentPort,
      tlsMode: this.currentPort === 465 ? 'Direct SSL (SMTPS)' : 'STARTTLS',
      authUsername: this.currentUser,
    };
  }

  /**
   * Safe environment variable audit - NEVER reveals secret values
   */
  public getEnvironmentAudit() {
    const inspectVar = (key: string) => {
      const val = process.env[key];
      if (!val) {
        return { set: false, length: 0, status: 'NOT_SET' };
      }
      const trimmed = val.trim();
      const isPlaceholder =
        trimmed.startsWith('your-') ||
        trimmed.includes('example.com') ||
        trimmed.includes('change_me') ||
        trimmed === 'placeholder';
      const isSecret = key.includes('PASS') || key.includes('PASSWORD');
      return {
        set: true,
        length: trimmed.length,
        status: isPlaceholder ? 'PLACEHOLDER' : 'CONFIGURED',
        format: isSecret
          ? (/^[a-z]{4}\s?[a-z]{4}\s?[a-z]{4}\s?[a-z]{4}$/i.test(trimmed)
              ? '16_CHAR_GMAIL_APP_PASSWORD'
              : 'CUSTOM_STRING')
          : undefined,
        preview: isSecret
          ? `*** (${trimmed.length} chars)`
          : (trimmed.includes('@') ? `***@${trimmed.split('@')[1]}` : trimmed),
      };
    };

    return {
      GMAIL_USER: inspectVar('GMAIL_USER'),
      GMAIL_APP_PASSWORD: inspectVar('GMAIL_APP_PASSWORD'),
      SMTP_HOST: inspectVar('SMTP_HOST'),
      SMTP_PORT: inspectVar('SMTP_PORT'),
      SMTP_USER: inspectVar('SMTP_USER'),
      SMTP_PASS: inspectVar('SMTP_PASS'),
      EMAIL_FROM: inspectVar('EMAIL_FROM'),
    };
  }

  /**
   * Runs transporter.verify() and logs active configuration and connection status
   */
  public async verifyActiveTransporter(): Promise<{
    success: boolean;
    config: {
      host: string;
      port: number;
      tlsMode: string;
      authUsername: string;
    };
    error?: {
      type: string;
      message: string;
      code?: string;
      command?: string;
      response?: string;
      responseCode?: number;
    };
    elapsedMs: number;
  }> {
    if (!this.currentUser || !this.currentPass) {
      this.initTransporter();
    }

    const config = {
      host: this.currentHost || 'smtp.gmail.com',
      port: this.currentPort || 465,
      tlsMode: this.currentPort === 465 ? 'Direct SSL (SMTPS)' : 'STARTTLS',
      authUsername: this.currentUser || 'UNSET',
    };

    if (!this.currentUser || !this.currentPass) {
      return {
        success: false,
        config,
        error: {
          type: 'MISSING_ENV_VARIABLE',
          message: 'Missing Gmail credentials: GMAIL_USER and/or GMAIL_APP_PASSWORD environment variables are not set.',
        },
        elapsedMs: 0,
      };
    }

    const t = this.primaryTransporter;
    if (!t) {
      return {
        success: false,
        config,
        error: {
          type: 'MISSING_ENV_VARIABLE',
          message: 'Primary nodemailer transporter could not be initialized.',
        },
        elapsedMs: 0,
      };
    }

    const start = Date.now();
    try {
      await t.verify();
      const elapsedMs = Date.now() - start;
      console.log(
        `[EmailService] [TRANSPORTER VERIFICATION SUCCESS] Verified in ${elapsedMs}ms | Host: ${config.host}:${config.port} | TLS Mode: ${config.tlsMode} | Auth User: ${config.authUsername}`
      );
      return {
        success: true,
        config,
        elapsedMs,
      };
    } catch (err: any) {
      const elapsedMs = Date.now() - start;
      const cat = this.categorizeError(err);
      console.error(
        `[EmailService] [TRANSPORTER VERIFICATION FAILED] Failed in ${elapsedMs}ms | Host: ${config.host}:${config.port} | TLS Mode: ${config.tlsMode} | Auth User: ${config.authUsername}`,
        {
          type: cat.type,
          message: err?.message,
          code: err?.code,
          command: err?.command,
          response: err?.response,
          responseCode: err?.responseCode,
        }
      );
      return {
        success: false,
        config,
        error: {
          type: cat.type,
          message: err?.message || cat.message,
          code: err?.code,
          command: err?.command,
          response: err?.response,
          responseCode: err?.responseCode,
        },
        elapsedMs,
      };
    }
  }

  /**
   * Helper to categorize SMTP errors with descriptive server-side messages.
   * Clearly distinguishes:
   * 1. Gmail authentication / invalid App Password (GMAIL_AUTH_INVALID_APP_PASSWORD)
   * 2. SMTP connection timeout (SMTP_CONNECTION_TIMEOUT)
   * 3. DNS/network failure (DNS_NETWORK_FAILURE)
   * 4. TLS/STARTTLS failure (TLS_STARTTLS_FAILURE)
   * 5. recipient rejection (RECIPIENT_REJECTION)
   * 6. missing environment variable (MISSING_ENV_VARIABLE)
   */
  public categorizeError(err: any): { type: string; message: string; diagnostic: any } {
    if (!err) {
      return {
        type: 'UNKNOWN',
        message: 'Unknown error occurred during SMTP dispatch',
        diagnostic: {},
      };
    }
    const code = String(err.code || '');
    const resp = String(err.response || '');
    const respCode = Number(err.responseCode || 0);
    const command = String(err.command || '');
    const msg = String(err.message || '');

    const diagnostic = {
      message: msg,
      code: code || undefined,
      command: command || undefined,
      response: resp || undefined,
      responseCode: respCode || undefined,
    };

    if (
      code === 'EAUTH' ||
      respCode === 535 ||
      /invalid credentials|username and password not accepted|badcredentials|authentication failed/i.test(msg) ||
      /535/.test(resp)
    ) {
      return {
        type: 'GMAIL_AUTH_INVALID_APP_PASSWORD',
        message:
          'Gmail authentication failed: The provided Google Account App Password or username was rejected (Error 535). Please verify GMAIL_USER and 16-character GMAIL_APP_PASSWORD.',
        diagnostic,
      };
    }
    if (code === 'ETIMEDOUT' || code === 'ESOCKETTIMEDOUT' || /connection timeout|greeting timeout|socket timeout/i.test(msg)) {
      return {
        type: 'SMTP_CONNECTION_TIMEOUT',
        message: `SMTP connection timeout: smtp.gmail.com:${this.currentPort} did not respond within the allocated timeout.`,
        diagnostic,
      };
    }
    if (
      code === 'ENOTFOUND' ||
      code === 'EAI_AGAIN' ||
      code === 'ECONNREFUSED' ||
      code === 'ENETUNREACH' ||
      code === 'EHOSTUNREACH' ||
      /dns|getaddrinfo/i.test(msg)
    ) {
      return {
        type: 'DNS_NETWORK_FAILURE',
        message: `DNS/network failure: Unable to establish a network route or resolve hostname smtp.gmail.com (${code || msg}).`,
        diagnostic,
      };
    }
    if (/tls|ssl|handshake|certificate|starttls|alert/i.test(msg) || code === 'ERR_SSL_WRONG_VERSION_NUMBER') {
      return {
        type: 'TLS_STARTTLS_FAILURE',
        message: `TLS/STARTTLS failure: Negotiation or encryption handshake failed (${msg}).`,
        diagnostic,
      };
    }
    if (respCode === 550 || respCode === 553 || respCode === 501 || /recipient rejected|mailbox unavailable|user not found/i.test(msg)) {
      return {
        type: 'RECIPIENT_REJECTION',
        message: `Recipient rejection: Gmail rejected recipient address (${resp || msg}).`,
        diagnostic,
      };
    }
    return {
      type: 'DELIVERY_ERROR',
      message: `SMTP delivery error: ${msg || resp || code}`,
      diagnostic,
    };
  }

  /**
   * Determines whether an error is permanent (fail fast immediately without retrying alternate port).
   */
  private isPermanentFailure(err: any): boolean {
    if (!err) return false;
    const code = String(err.code || '');
    const resp = String(err.response || '');
    const respCode = Number(err.responseCode || 0);
    const msg = String(err.message || '').toLowerCase();

    // Authentication failure is permanent across ports
    if (code === 'EAUTH' || respCode === 535 || /username and password not accepted/i.test(msg) || /535/.test(resp)) {
      return true;
    }
    // Recipient rejection is permanent
    if (respCode === 550 || respCode === 553 || respCode === 501) {
      return true;
    }
    // Protocol / argument error
    if (respCode >= 500 && respCode < 600 && respCode !== 530) {
      return true;
    }
    return false;
  }

  public async sendEmail(options: EmailSendOptions): Promise<EmailDispatchResult> {
    const timestamp = new Date().toISOString();
    const startTime = Date.now();
    const fromAddress =
      process.env.EMAIL_FROM ||
      (this.currentUser
        ? `"RESIDENTIAL PDS PUBLIC SCHOOL, SHEOHAR" <${this.currentUser}>`
        : '"RESIDENTIAL PDS PUBLIC SCHOOL, SHEOHAR" <no-reply@pradnyaschool.edu.in>');

    if (!this.isConfigured || !this.currentUser || !this.currentPass) {
      this.initTransporter();
    }

    if (!this.currentUser || !this.currentPass) {
      console.error(
        `[EmailService] [CONFIG ERROR] Cannot send email to ${options.to}: Missing Gmail credentials (GMAIL_USER / GMAIL_APP_PASSWORD).`
      );
      return {
        success: false,
        error: 'Gmail SMTP credentials (GMAIL_USER / GMAIL_APP_PASSWORD) are not configured on the server.',
        diagnostic: {
          failureType: 'MISSING_ENV_VARIABLE',
          activeConfig: {
            host: this.currentHost || 'smtp.gmail.com',
            port: this.currentPort || 465,
            tlsMode: this.currentPort === 465 ? 'Direct SSL (SMTPS)' : 'STARTTLS',
            authUsername: 'UNSET',
          },
        },
        timestamp,
      };
    }

    // Explicitly report active configuration (Requirement 9: Do NOT silently switch)
    const activeConfig = {
      host: this.currentHost,
      port: this.currentPort,
      tlsMode: this.currentPort === 465 ? 'Direct SSL (SMTPS)' : 'STARTTLS',
      authUsername: this.currentUser,
    };
    console.log(
      `[EmailService] [ACTIVE SMTP CONFIGURATION] Host: ${activeConfig.host} | Port: ${activeConfig.port} | TLS Mode: ${activeConfig.tlsMode} | Auth User: ${activeConfig.authUsername}`
    );

    // Requirement 3: Run transporter.verify() and log whether Gmail SMTP authentication/connection succeeds
    const verification = await this.verifyActiveTransporter();
    if (!verification.success) {
      console.error(
        `[EmailService] [PRE-SEND VERIFICATION BLOCKED] Verification failed before sendMail() to ${options.to}:`,
        verification.error
      );
      return {
        success: false,
        error: verification.error?.message || 'Gmail SMTP connection verification failed.',
        diagnostic: {
          verificationResult: 'FAILED',
          failureType: verification.error?.type || 'UNKNOWN',
          activeConfig,
          error: verification.error,
        },
        timestamp,
      };
    }

    const mailPayload = {
      from: fromAddress,
      to: options.to,
      subject: options.subject,
      html: options.html,
      text: options.text || options.html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(),
      headers: {
        'X-Priority': '1',
        'X-MSMail-Priority': 'High',
        'Importance': 'high',
      },
    };

    let lastError: any = null;

    // 1. Primary Transporter Attempt
    if (this.primaryTransporter) {
      try {
        console.log(
          `[EmailService] [SENDING] Dispatching to ${options.to} via ${activeConfig.host}:${activeConfig.port} (${activeConfig.tlsMode})...`
        );
        const info = await this.primaryTransporter.sendMail(mailPayload);
        const elapsed = Date.now() - startTime;
        console.log(
          `[EmailService] [SEND SUCCESS] SMTP email successfully accepted by Gmail for ${options.to} via port ${activeConfig.port} in ${elapsed}ms (Message ID: ${info.messageId})`
        );
        return {
          success: true,
          messageId: info.messageId,
          timestamp,
          diagnostic: {
            verificationResult: 'VERIFIED',
            activeConfig,
            acceptedRecipients: info.accepted,
            rejectedRecipients: info.rejected,
            smtpResponse: info.response,
            elapsedMs: elapsed,
          },
        };
      } catch (err: any) {
        lastError = err;
        const categorized = this.categorizeError(err);
        console.error(`[EmailService] [PRIMARY SEND FAILED] ${categorized.message}`, {
          activeConfig,
          verificationResult: 'VERIFIED_PRIOR_TO_SEND',
          failureType: categorized.type,
          'error.message': err?.message,
          'error.code': err?.code,
          'error.command': err?.command,
          'error.response': err?.response,
          'error.responseCode': err?.responseCode,
          elapsedMs: Date.now() - startTime,
        });

        // Fail fast immediately on permanent errors (e.g. auth rejected, bad recipient)
        if (this.isPermanentFailure(err)) {
          return {
            success: false,
            error: categorized.message,
            diagnostic: {
              verificationResult: 'VERIFIED_PRIOR_TO_SEND',
              failureType: categorized.type,
              activeConfig,
              'error.message': err?.message,
              'error.code': err?.code,
              'error.command': err?.command,
              'error.response': err?.response,
              'error.responseCode': err?.responseCode,
            },
            timestamp,
          };
        }
      }
    }

    // 2. Automatic Failover Transporter Attempt - Explicitly reported, not silent (Requirement 9)
    const remainingTime = 8000 - (Date.now() - startTime);
    if (this.fallbackTransporter && remainingTime > 2000) {
      const fallbackPort = this.currentPort === 465 ? 587 : 465;
      const fallbackConfig = {
        host: this.currentHost,
        port: fallbackPort,
        tlsMode: fallbackPort === 465 ? 'Direct SSL (SMTPS)' : 'STARTTLS',
        authUsername: this.currentUser,
      };
      console.log(
        `[EmailService] [FALLBACK INITIATED] Non-silent failover to secondary configuration: Host: ${fallbackConfig.host} | Port: ${fallbackConfig.port} | TLS Mode: ${fallbackConfig.tlsMode} | Auth User: ${fallbackConfig.authUsername}`
      );
      try {
        const info = await this.fallbackTransporter.sendMail(mailPayload);
        const elapsed = Date.now() - startTime;
        console.log(
          `[EmailService] [FALLBACK SUCCESS] SMTP email delivered to ${options.to} via fallback port ${fallbackPort} in ${elapsed}ms (Message ID: ${info.messageId})`
        );
        return {
          success: true,
          messageId: info.messageId,
          timestamp,
          diagnostic: {
            verificationResult: 'VERIFIED',
            activeConfig: fallbackConfig,
            acceptedRecipients: info.accepted,
            rejectedRecipients: info.rejected,
            smtpResponse: info.response,
            elapsedMs: elapsed,
          },
        };
      } catch (err: any) {
        lastError = err;
        const categorized = this.categorizeError(err);
        console.error(`[EmailService] [FALLBACK FAILED] ${categorized.message}`, {
          activeConfig: fallbackConfig,
          failureType: categorized.type,
          'error.message': err?.message,
          'error.code': err?.code,
          'error.command': err?.command,
          'error.response': err?.response,
          'error.responseCode': err?.responseCode,
          elapsedMs: Date.now() - startTime,
        });
      }
    }

    // All attempts failed - log final complete diagnostic error
    const finalCategorized = this.categorizeError(lastError);
    console.error(`[EmailService] [DELIVERY CRITICAL FAILURE] Unable to deliver email to ${options.to}:`, {
      failureType: finalCategorized.type,
      'error.message': lastError?.message,
      'error.code': lastError?.code,
      'error.command': lastError?.command,
      'error.response': lastError?.response,
      'error.responseCode': lastError?.responseCode,
      activeConfig,
    });

    return {
      success: false,
      error: finalCategorized.message,
      diagnostic: {
        failureType: finalCategorized.type,
        activeConfig,
        'error.message': lastError?.message,
        'error.code': lastError?.code,
        'error.command': lastError?.command,
        'error.response': lastError?.response,
        'error.responseCode': lastError?.responseCode,
      },
      timestamp,
    };
  }

  /**
   * Template: Password Reset Link Email (Strict HTML Email Specification)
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
    table { border-collapse: collapse; mso-table-lspace: 0pt; mso-table-rspace: 0pt; }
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
                <p style="margin: 0 0 6px 0;"><strong>Reset link expiration time:</strong> 15–30 minutes (This link will expire in <strong>${expiresInMinutes} minutes</strong>).</p>
                <p style="margin: 0;"><strong>Single-use reset token:</strong> This link can only be used once to set a new password.</p>
              </div>

              <!-- Security warning -->
              <p style="margin: 20px 0 0 0; font-size: 13px; color: #64748b; line-height: 1.5;">
                <strong>Security Warning:</strong> If you did not request this reset, ignore this email. Your password will remain unchanged and your account is completely secure.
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

Click the button or link below to create a new password:
${resetUrl}

Reset link expiration time: 15–30 minutes (Valid for ${expiresInMinutes} minutes)
Single-use reset token: This link can only be used once.

Security Warning: If you did not request this reset, ignore this email.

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
   * Template: Password Successfully Changed Confirmation
   */
  public async sendPasswordChangedConfirmation(params: {
    to: string;
    userName: string;
    identifier: string;
    schoolName: string;
    portalUrl: string;
  }): Promise<EmailDispatchResult> {
    const { to, userName, identifier, schoolName, portalUrl } = params;

    const html = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background-color: #f1f5f9; margin: 0; padding: 24px; color: #1e293b; }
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
        <tr><td>Login ID / Identifier</td><td><strong style="font-family: monospace;">${identifier}</strong></td></tr>
        <tr><td>Updated On</td><td>${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST</td></tr>
        <tr><td>Account Status</td><td><span style="color: #059669; font-weight: 700;">Active</span></td></tr>
      </table>

      <p style="text-align: center; margin: 24px 0;">
        <a href="${portalUrl}" class="cta-btn" target="_blank">Sign In to Portal &rarr;</a>
      </p>

      <div class="security-notice">
        <strong>Important Security Notice:</strong> If you did NOT initiate this password reset, please contact the school office or IT administrator immediately to protect your account.
      </div>
    </div>
    <div class="footer">
      &copy; ${new Date().getFullYear()} ${schoolName}. All rights reserved.<br>
      Automated Security Alert &bull; Do not reply to this email.
    </div>
  </div>
</body>
</html>
    `;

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

Important Security Notice: If you did not initiate this change, please contact the school administration immediately.
    `.trim();

    return this.sendEmail({
      to,
      subject: `[${schoolName}] Security Notice: Your password has been successfully updated`,
      html,
      text,
    });
  }

  /**
   * Template: Account Created Welcome Email with Login Details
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

    const html = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background-color: #f1f5f9; margin: 0; padding: 24px; color: #1e293b; }
    .container { max-width: 580px; margin: 0 auto; background: #ffffff; border-radius: 16px; overflow: hidden; border: 1px solid #e2e8f0; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.05); }
    .header { background: linear-gradient(135deg, #1e3a8a 0%, #3b82f6 100%); padding: 32px 24px; text-align: center; color: #ffffff; }
    .header h1 { margin: 0; font-size: 20px; font-weight: 700; }
    .content { padding: 32px 28px; line-height: 1.6; font-size: 14px; }
    .cred-box { background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 12px; padding: 20px; margin: 20px 0; }
    .cred-row { display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px dashed #e2e8f0; font-size: 13px; }
    .cred-row:last-child { border-bottom: none; }
    .cta-btn { display: inline-block; background: #1e3a8a; color: #ffffff !important; text-decoration: none; padding: 12px 28px; border-radius: 10px; font-weight: 600; font-size: 14px; margin-top: 16px; }
    .security-notice { background: #eff6ff; border-left: 4px solid #3b82f6; padding: 14px; border-radius: 6px; font-size: 12px; color: #1e40af; margin-top: 24px; }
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
      <p>Your institutional portal account as <strong>${roleName}</strong> has been successfully provisioned. You can now access your dashboard, attendance, timetable, results, and administrative communications.</p>
      
      <div class="cred-box">
        <div style="font-weight: 700; font-size: 14px; color: #1e3a8a; margin-bottom: 10px;">Your Official Login Credentials:</div>
        <table style="width: 100%; border-collapse: collapse;">
          <tr>
            <td style="padding: 6px 0; color: #64748b;">Portal Web Address:</td>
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
            <td style="padding: 6px 0; color: #64748b;">Temporary Password:</td>
            <td style="padding: 6px 0; text-align: right;"><strong style="font-family: monospace; font-size: 14px; background: #fef08a; color: #854d0e; padding: 2px 6px; border-radius: 4px;">${temporaryPassword}</strong></td>
          </tr>
          `
              : `
          <tr>
            <td style="padding: 6px 0; color: #64748b;">Access Mode:</td>
            <td style="padding: 6px 0; text-align: right;"><strong>${roleName === 'Student' ? 'Admission No. + DOB (DD-MM-YYYY)' : roleName === 'Parent' ? 'Registered Mobile + DOB or Password' : 'Password Login'}</strong></td>
          </tr>
          `
          }
          <tr>
            <td style="padding: 6px 0; color: #64748b;">Assigned Role:</td>
            <td style="padding: 6px 0; text-align: right;"><strong>${roleName}</strong></td>
          </tr>
        </table>
      </div>

      ${
        instructions
          ? `<p style="font-size: 13px; color: #475569; background: #f8fafc; padding: 12px; border-radius: 8px;">${instructions}</p>`
          : ''
      }

      <p style="text-align: center; margin: 20px 0;">
        <a href="${portalUrl}" class="cta-btn" target="_blank">Access School Portal &rarr;</a>
      </p>

      <div class="security-notice">
        <strong>Security Notice:</strong> Upon your first sign-in, we recommend reviewing your profile details and updating your password under <em>My Profile &rarr; Change Password</em>. Never share your credentials with unauthorized individuals.
      </div>
    </div>
    <div class="footer">
      &copy; ${new Date().getFullYear()} ${schoolName}. All rights reserved.<br>
      Institutional IT & Admissions Cell.
    </div>
  </div>
</body>
</html>
    `;

    return this.sendEmail({
      to,
      subject: `[${schoolName}] Welcome! Your Portal Login Details (${identifier})`,
      html,
    });
  }

  /**
   * Template: Admin Generated Temporary Password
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

    const html = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background-color: #f1f5f9; margin: 0; padding: 24px; color: #1e293b; }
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
    .security-notice { background: #fef2f2; border-left: 4px solid #ef4444; padding: 14px; border-radius: 6px; font-size: 12px; color: #991b1b; margin-top: 24px; }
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
      <p>A school administrator has issued a new temporary password for your account.</p>
      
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

      <div class="security-notice">
        <strong>Security Notice:</strong> Please sign in and change this temporary password immediately from your profile settings. Do not share this password with any unauthorized persons.
      </div>
    </div>
    <div class="footer">
      &copy; ${new Date().getFullYear()} ${schoolName}. All rights reserved.<br>
      Automated credential transmission.
    </div>
  </div>
</body>
</html>
    `;

    return this.sendEmail({
      to,
      subject: `[${schoolName}] Temporary Password Generated for Your Account`,
      html,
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

    const html = `
<!DOCTYPE html>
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
      Automated credential dispatch &bull; Please do not reply directly to this automated email.
    </div>
  </div>
</body>
</html>
    `.trim();

    const text = `
Welcome to Residential PDS Public School, Sheohar

Dear ${staffName},

Your staff portal account has been successfully created.

Employee ID: ${employeeId}
User ID: ${portalUserId}
Role: [${roleName}]
Initial Password: ${temporaryPassword}
Login: ${portalUrl}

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
}

export const emailService = new EmailService();
