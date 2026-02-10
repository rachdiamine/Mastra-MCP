import { extractInquiry } from './mastra/agents/emailExtractor.js';
import {classifyInquiry} from './mastra/agents/emailExtractor.js';
const EMAIL_CONTENT = `
---------- Forwarded message ---------
From: Pan, Xingyi (Shanghai) <Xingyi.Pan@sgs.com>
Date: Fri, 16 Jan 2026 at 03:13
Subject: 【Enquiry】4G T-Box_16 Countries
To: amine rachdi <amine.rachdi@realtimetypeapprovals.com>


Dear Amine,

Hope you are doing well.
We got an enquiry about a 4G T-Box product. Client hasn't prepared the datasheet yet. The technical is 4G only.
Target countries are as follows:
Benin
Burkina Faso
Cape Verde
Côte d'Ivoire
The Gambia
Ghana
Guinea
Guinea-Bissau
Libya
Mali
Mauritania
Niger
Nigeria
Senegal
Sierra Leone
Togo

Please help with the following:
Please advise all of the countries that requires local test or sample inspection, and advise what kind of accessories will be needed
Kindly share the quotation with lead time and sample/accessory requirement for Niger
Also could you please advise if any of these countries has any special requirement for 4G products?

Thank you!

提醒
假期预警：12月和1月期间，受公共假期和工作人员休假影响，中东、非洲国家的官方认证机构工作处理速度会有所减慢或暂停。建议在常规周期的基础上，预留6-8周的缓冲时间。
也门MTIT：官方已恢复工作，但由于暂停工作期间积压大量申请，目前尚未明确通知已提交申请的预计发证时间和新申请的周期。

Best,



Xingyi Pan



Global Market Access (GMA)

Connectivity & Products - Automotive Services



SGS-CSTC Standards Technical Services Co., Ltd.

No. 69, Block 1159, Kangqiao Road East, Kangqiao Industrial Park, Pudong District, Shanghai, China

中国上海浦东康桥东路1159弄69号

Tel: +86 21 61402666

Mobile: +86 15000126226

E-mail:  Xingyi.Pan@sgs.com

Website: www.sgsgroup.com.cn
`;

async function main() {
  console.log('Starting Classification...\n');
  const result_classification = await classifyInquiry(EMAIL_CONTENT);
  console.log(JSON.stringify(result_classification, null, 2));
  console.log('Starting extraction...\n');
  const result = await extractInquiry(EMAIL_CONTENT);
  console.log(JSON.stringify(result, null, 2));
  
  
}

main().catch(console.error);
