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
  timestamp: string;
}

class EmailService {
  private transporter: Transporter | null = null;
  private configured = false;
  private host = 'smtp.gmail.com';
  private port = 587;
  private user: string | null = null;

  constructor() {
    this.initGmailSmtp();
  }

  /**
   * Initializes the single Gmail SMTP transporter using STARTTLS on port 587.
   * Strictly avoids port 465 and all other external providers.
   */
  private initGmailSmtp() {
    // 1. Resolve host - strictly Gmail SMTP
    const rawHost = (process.env.SMTP_HOST || '').trim();
    this.host = rawHost && rawHost.includes('.') && rawHost.toLowerCase() !== 'localhost'
      ? rawHost
      : 'smtp.gmail.com';

    // 2. Resolve port - strictly force 587 (never allow 465)
    const rawPort = parseInt((process.env.SMTP_PORT || '587').trim(), 10);
    if (rawPort === 465) {
      console.warn('[EmailService] Port 465 is blocked on Render. Re-routing to standard submission port 587 with STARTTLS.');
      this.port = 587;
    } else if (!isNaN(rawPort) && rawPort > 0) {
      this.port = rawPort;
    } else {
      this.port = 587;
    }

    // 3. Resolve credentials from backend environment variables only
    const rawUser = (
      process.env.SMTP_USER ||
      process.env.GMAIL_USER ||
      ''
    ).trim();

    const rawPass = (
      process.env.SMTP_PASS ||
      process.env.GMAIL_APP_PASSWORD ||
      ''
    ).trim().replace(/\s+/g, '');

    // Validate credentials
    if (rawUser && rawUser.includes('@') && rawPass) {
      this.user = rawUser.toLowerCase();

      try {
        this.transporter = nodemailer.createTransport({
          host: this.host,
          port: this.port,
          secure: false, // Port 587 uses STARTTLS (secure must be false)
          requireTLS: true, // Enforce TLS upgrade
          auth: {
            user: this.user,
            pass: rawPass,
          },
          tls: {
            rejectUnauthorized: false,
            minVersion: 'TLSv1.2',
          },
          connectionTimeout: 10000,
          greetingTimeout: 10000,
          socketTimeout: 15000,
        });

        this.configured = true;
      } catch (err: any) {
        console.error('[EmailService] Failed to initialize Gmail SMTP transporter:', this.sanitizeError(err));
        this.transporter = null;
        this.configured = false;
      }
    } else {
      this.transporter = null;
      this.configured = false;
    }

    // Safe startup logging as required
    console.log('[EmailService] Provider: Gmail SMTP');
    console.log(`[EmailService] Host: ${this.host}`);
    console.log(`[EmailService] Port: ${this.port}`);
    console.log('[EmailService] TLS: STARTTLS');
  }

  /**
   * Sanitizes error messages so credentials, passwords, and tokens are never logged.
   */
  private sanitizeError(err: any): string {
    if (!err) return 'Unknown SMTP error';
    const msg = String(err.message || err || '');
    return msg
      .replace(/[a-zA-Z0-9_-]{20,}/g, '***')
      .replace(/(?:pass|password|app_password|key|token)=([^\s&]+)/gi, '$1=***');
  }

  /**
   * Sends an email via Gmail SMTP over port 587 STARTTLS.
   */
  public async sendEmail(options: EmailSendOptions): Promise<EmailDispatchResult> {
    const timestamp = new Date().toISOString();

    if (!this.transporter || !this.configured || !this.user) {
      console.error('[EmailService] SMTP error: Gmail SMTP credentials (GMAIL_USER / GMAIL_APP_PASSWORD) are not configured.');
      return {
        success: false,
        provider: 'Gmail SMTP',
        error: 'Unable to send the email. Please try again later.',
        timestamp,
      };
    }

    console.log('[EmailService] Sending email...');

    const rawFrom = (
      process.env.EMAIL_FROM ||
      this.user ||
      'rohit21oc@gmail.com'
    ).trim();

    const fromAddress = rawFrom.includes('<')
      ? rawFrom
      : `RESIDENTIAL PDS PUBLIC SCHOOL, SHEOHAR <${rawFrom}>`;

    try {
      const info = await this.transporter.sendMail({
        from: fromAddress,
        to: options.to,
        subject: options.subject,
        html: options.html,
        text: options.text || options.html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(),
      });

      console.log('[EmailService] Email sent successfully');

      return {
        success: true,
        provider: 'Gmail SMTP',
        messageId: info.messageId,
        timestamp,
      };
    } catch (err: any) {
      console.error('[EmailService] SMTP error:', this.sanitizeError(err));

      return {
        success: false,
        provider: 'Gmail SMTP',
        error: 'Unable to send the email. Please try again later.',
        timestamp,
      };
    }
  }

  /**
   * Status check for diagnostic endpoints
   */
  public getStatus() {
    return {
      configured: this.configured,
      provider: 'Gmail SMTP',
      host: this.host,
      port: this.port,
      tls: 'STARTTLS',
      sender: process.env.EMAIL_FROM || this.user || 'rohit21oc@gmail.com',
    };
  }

  /**
   * Diagnostic environment audit
   */
  public getEnvironmentAudit() {
    return {
      provider: 'Gmail SMTP',
      host: this.host,
      port: this.port,
      tls: 'STARTTLS',
      configured: this.configured,
      sender: process.env.EMAIL_FROM || this.user || 'rohit21oc@gmail.com',
      timestamp: new Date().toISOString(),
    };
  }

  /**
   * Verifies the SMTP transporter connection
   */
  public async verifyActiveTransporter(): Promise<{ success: boolean; config: any; error?: string }> {
    const config = this.getStatus();
    if (!this.transporter || !this.configured) {
      return {
        success: false,
        config,
        error: 'Gmail SMTP transporter is not configured.',
      };
    }

    try {
      await this.transporter.verify();
      return {
        success: true,
        config,
      };
    } catch (err: any) {
      return {
        success: false,
        config,
        error: this.sanitizeError(err),
      };
    }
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
