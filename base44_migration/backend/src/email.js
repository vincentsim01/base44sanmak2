import { Resend } from 'resend';

const formatMoney = (amount) =>
  new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(Number(amount || 0));

const escapeHtml = (value = '') =>
  String(value).replace(
    /[&<>"']/g,
    (character) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[character]
  );

const sendEmail = async ({ to, subject, html }) => {
  try {
    if (!process.env.RESEND_API_KEY) {
      console.warn('Email skipped: RESEND_API_KEY is not configured.');
      return;
    }

    const resend = new Resend(process.env.RESEND_API_KEY);

    const result = await resend.emails.send({
      from: process.env.EMAIL_FROM || 'Sanmak <noreply@santosamakmur.com>',
      to,
      subject,
      html,
    });

    if (result.error) {
      console.error('Resend email error:', result.error);
    } else {
      console.log(`Email sent to ${to}: ${subject}`);
    }
  } catch (error) {
    // Email failure must not break registration, checkout or payment.
    console.error('Email sending failed:', error.message);
  }
};

export const sendWelcomeEmail = async (user) => {
  if (!user?.email) return;

  const name = escapeHtml(user.name || 'Customer');

  await sendEmail({
    to: user.email,
    subject: 'Welcome to Sanmak!',
    html: `
      <div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#333">
        <h2 style="color:#02BF2D">Welcome to Sanmak!</h2>
        <p>Hello ${name},</p>
        <p>Thank you for registering with Sanmak, your wholesale socks and gloves distributor.</p>
        <p>Your account has been created successfully. You can now browse our products and place orders.</p>
        <p>Thank you for choosing Sanmak!</p>
        <p>Best regards,<br>Sanmak Team</p>
        <p><a href="${escapeHtml(process.env.FRONTEND_URL || 'https://sanmakfork2.vercel.app')}">Visit Sanmak</a></p>
      </div>
    `,
  });
};

export const sendOrderConfirmationEmail = async (order, items = []) => {
  if (!order?.customer_email) return;

  const name = escapeHtml(order.customer_name || 'Customer');
  const orderNumber = escapeHtml(order.order_number || '');
  const itemRows = items
    .map(
      (item) => `
    <tr>
      <td style="padding:8px;border-bottom:1px solid #eee">
        ${escapeHtml(item.product_name)}
        ${item.color ? ` (${escapeHtml(item.color)})` : ''}
      </td>
      <td style="padding:8px;border-bottom:1px solid #eee;text-align:center">
        ${Number(item.quantity)}
      </td>
      <td style="padding:8px;border-bottom:1px solid #eee;text-align:right">
        ${formatMoney(item.line_total)}
      </td>
    </tr>
  `
    )
    .join('');

  await sendEmail({
    to: order.customer_email,
    subject: `Sanmak order received - ${orderNumber}`,
    html: `
      <div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#333">
        <h2 style="color:#02BF2D">Thank you for your order!</h2>
        <p>Hello ${name},</p>
        <p>We have received your order. Please complete your payment to proceed.</p>
        <h3>Order ${orderNumber}</h3>
        <table style="width:100%;border-collapse:collapse">
          <thead>
            <tr>
              <th style="text-align:left;padding:8px">Product</th>
              <th style="padding:8px">Qty</th>
              <th style="text-align:right;padding:8px">Amount</th>
            </tr>
          </thead>
          <tbody>${itemRows}</tbody>
        </table>
        <p>Subtotal: ${formatMoney(order.subtotal)}</p>
        <p>Shipping: ${formatMoney(order.shipping_cost)}</p>
        <p>Discount: ${formatMoney(order.discount)}</p>
        <h3>Total: ${formatMoney(order.total_amount)}</h3>
        <p>Payment status: Pending</p>
        <p>Thank you for shopping with Sanmak!</p>
      </div>
    `,
  });
};

export const sendPaymentConfirmationEmail = async (
  order,
  paymentMethod = 'Xendit'
) => {
  if (!order?.customer_email) return;

  const name = escapeHtml(order.customer_name || 'Customer');
  const orderNumber = escapeHtml(order.order_number || '');

  await sendEmail({
    to: order.customer_email,
    subject: `Payment received - Sanmak order ${orderNumber}`,
    html: `
      <div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#333">
        <h2 style="color:#02BF2D">Payment successful!</h2>
        <p>Hello ${name},</p>
        <p>We have successfully received your payment.</p>
        <h3>Order ${orderNumber}</h3>
        <p>Amount paid: <strong>${formatMoney(order.total_amount)}</strong></p>
        <p>Payment method: ${escapeHtml(paymentMethod)}</p>
        <p>Payment status: <strong>Paid</strong></p>
        <p>Your order is now being processed. Thank you for choosing Sanmak!</p>
      </div>
    `,
  });
};
