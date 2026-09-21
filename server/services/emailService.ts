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
  mocked?: boolean;
  previewOtp?: string;
  timestamp: string;
}

class EmailService {
  private transporter: Transporter | null = null;
  private isConfigured = false;
  private currentHost: string = 'smtp.gmail.com';
  private currentPort: number = 587;
  private currentUser: string | null = null;
  private currentPass: string | null = null;

  constructor() {
    this.initTransporter();
  }

  /**
   * Sanitizes host to prevent literal 'SMTP_HOST' placeholder crashes or invalid domain resolutions.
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
      !raw.includes('.'); // A real SMTP hostname (FQDN) like smtp.gmail.com MUST contain at least one dot

    if (isInvalid) {
      return 'smtp.gmail.com';
    }
    return raw;
  }

  /**
   * Sanitizes port to prevent invalid integer parsing.
   */
  private cleanPort(port: string | undefined, host: string): number {
    const raw = (port || '').trim();
    const parsed = parseInt(raw, 10);
    if (!isNaN(parsed) && parsed > 0 && parsed <= 65535) {
      // If host is Gmail, port 465 (Direct SSL) with family: 4 connects in <800ms
      // and avoids IPv6 ENETUNREACH / STARTTLS handshake failures on cloud hosts (Render/Cloud Run)
      if (host.includes('gmail.com') && (parsed === 587 || parsed === 25)) {
        return 465;
      }
      return parsed;
    }
    // Port 465 (Direct SSL) connects dramatically faster than 587 (which requires multiple STARTTLS roundtrips)
    return host.includes('gmail.com') ? 465 : 587;
  }

  /**
   * Sanitizes username and password to prevent dummy placeholder strings from causing crash loops.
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
      return raw;
    }
    if (type === 'pass') {
      // Remove any internal spaces in case a 16-char Google App Password was pasted with spaces
      return raw.replace(/\s+/g, '');
    }
    return raw;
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
    const smtpPort = this.cleanPort(rawPort, smtpHost);

    this.currentUser = gmailUser;
    this.currentPass = gmailPass;
    this.currentHost = smtpHost;
    this.currentPort = smtpPort;

    if (gmailUser && gmailPass) {
      try {
        const isSslDirect = smtpPort === 465;
        this.transporter = nodemailer.createTransport({
          host: smtpHost,
          port: smtpPort,
          secure: isSslDirect,
          family: 4, // CRITICAL: Forces IPv4 resolution to prevent ENETUNREACH on Cloud hosts/Docker
          pool: true,
          maxConnections: 5,
          maxMessages: 100,
          rateDelta: 1000,
          rateLimit: 5,
          auth: {
            user: gmailUser,
            pass: gmailPass,
          },
          tls: {
            rejectUnauthorized: false,
            minVersion: 'TLSv1.2',
          },
          connectionTimeout: 15000,
          greetingTimeout: 10000,
          socketTimeout: 15000,
        } as any);
        this.isConfigured = true;
        console.log(`[EmailService] SMTP Transporter configured (${smtpHost}:${smtpPort}, secure=${isSslDirect}, pool=true, user=${gmailUser})`);
        // Pre-warm the pool in background so user requests don't wait for TLS handshake
        this.transporter.verify().then(() => {
          console.log(`[EmailService] SMTP connection pool verified and pre-warmed.`);
        }).catch((vErr: any) => {
          console.warn(`[EmailService] SMTP pre-warm verification warning:`, vErr?.message || vErr);
        });
      } catch (err: any) {
        console.warn('[EmailService] Failed to initialize SMTP transporter:', err?.message);
        this.transporter = null;
        this.isConfigured = false;
      }
    } else {
      console.log('[EmailService] SMTP credentials not set or using placeholder. Running in simulated fallback mode.');
      this.transporter = null;
      this.isConfigured = false;
    }
  }

  public getStatus() {
    return {
      configured: this.isConfigured,
      sender: process.env.EMAIL_FROM || this.currentUser || 'no-reply@pradnyaschool.edu.in',
      service: this.currentHost === 'smtp.gmail.com' ? 'Gmail SMTP' : `Custom SMTP (${this.currentHost})`,
      host: this.currentHost,
      port: this.currentPort,
    };
  }

  public async sendEmail(options: EmailSendOptions): Promise<EmailDispatchResult> {
    const timestamp = new Date().toISOString();
    const fromAddress =
      process.env.EMAIL_FROM ||
      (this.currentUser
        ? `"RESIDENTIAL PDS PUBLIC SCHOOL, SHEOHAR" <${this.currentUser}>`
        : '"RESIDENTIAL PDS PUBLIC SCHOOL, SHEOHAR" <no-reply@pradnyaschool.edu.in>');

    if (!this.isConfigured || !this.transporter) {
      // Re-check in case env vars were updated at runtime
      this.initTransporter();
    }

    if (this.isConfigured && this.transporter && this.currentUser && this.currentPass) {
      try {
        const info = await this.transporter.sendMail({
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
        });
        console.log(`[EmailService] HTML email successfully delivered to ${options.to} (Message ID: ${info.messageId})`);
        return {
          success: true,
          messageId: info.messageId,
          timestamp,
        };
      } catch (error: any) {
        console.error(`[EmailService] Failed sending email to ${options.to}:`, error?.message || error);

        // Failover recovery: If port 465 had socket/handshake/timeout error, attempt 587 (or vice-versa)
        const isSocketOrTimeoutError =
          error?.code === 'ETIMEDOUT' ||
          error?.code === 'ECONNREFUSED' ||
          error?.code === 'ENOTFOUND' ||
          error?.code === 'ENETUNREACH' ||
          error?.code === 'EHOSTUNREACH' ||
          error?.code === 'ESOCKET' ||
          error?.message?.includes('timeout') ||
          error?.message?.includes('socket') ||
          error?.message?.includes('greeting') ||
          error?.message?.includes('UNREACH');

        if (isSocketOrTimeoutError && this.currentHost.includes('gmail.com')) {
          const fallbackPort = this.currentPort === 465 ? 587 : 465;
          const fallbackSecure = fallbackPort === 465;
          console.warn(`[EmailService] Retrying send to ${options.to} via failover port ${fallbackPort} (secure=${fallbackSecure}, family=4)...`);
          try {
            const fallbackTransporter = nodemailer.createTransport({
              host: 'smtp.gmail.com',
              port: fallbackPort,
              secure: fallbackSecure,
              family: 4, // CRITICAL: IPv4 resolution
              pool: false,
              auth: {
                user: this.currentUser,
                pass: this.currentPass,
              },
              tls: {
                rejectUnauthorized: false,
                minVersion: 'TLSv1.2',
              },
              connectionTimeout: 15000,
              greetingTimeout: 10000,
              socketTimeout: 15000,
            } as any);
            const fallbackInfo = await fallbackTransporter.sendMail({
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
            });
            console.log(`[EmailService] Email successfully delivered via failover port ${fallbackPort} (Message ID: ${fallbackInfo.messageId})`);
            this.transporter = fallbackTransporter;
            this.currentPort = fallbackPort;
            return {
              success: true,
              messageId: fallbackInfo.messageId,
              timestamp,
            };
          } catch (retryErr: any) {
            console.error(`[EmailService] Failover delivery to port ${fallbackPort} also failed:`, retryErr?.message || retryErr);
          }
        }

        // Return clear, actionable error rather than hiding the failure
        return {
          success: false,
          error: `SMTP delivery failed: ${error?.message || 'Unable to deliver message'}`,
          timestamp,
        };
      }
    }

    // If SMTP credentials are not configured in environment, run in simulated mode
    console.log(`[EmailService] [SIMULATED] Email simulated for ${options.to}`);
    console.log(`[EmailService] Subject: ${options.subject}`);

    return {
      success: true,
      messageId: `simulated-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
      mocked: true,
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
