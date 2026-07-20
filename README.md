This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

## V2Pay 配置

在线支付使用 V2Pay V2 API。复制 `.env.example` 中的 `V2PAY_*` 配置到根目录 `.env`，填写商户 ID、商户私钥和 V2Pay 平台公钥。API 请求发送到 `https://v2pay.ruantech.top/api/pay/create`，异步通知地址为：`{V2PAY_PUBLIC_BASE_URL}/api/payment/v2pay/notify`。

如果使用支付宝/微信个人收款监听插件，应将 `V2PAY_METHOD` 设置为 `web`。该通道可能返回 `sms_forwarder` 和金额变动二维码，这是个人收款监听的正常返回格式，不是官方 H5 支付。

`V2PAY_PUBLIC_BASE_URL` 必须是你自己订单系统的外网地址，不能填写 V2Pay API 地址或 `localhost`。商户公钥需要在 V2Pay 后台登记；本系统服务端使用商户私钥签名、使用平台公钥验签。

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
