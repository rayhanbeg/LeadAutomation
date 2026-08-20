/*
 * Seed a demo Tenant + Agent so you can test the chat loop end-to-end.
 * Idempotent: re-running updates the existing demo records instead of duplicating.
 *
 * Run from the backend/ folder:   node scripts/seed.js
 * Optional: pick the agent model:  SEED_MODEL=claude-sonnet-5 node scripts/seed.js
 */
import { connectDB, disconnectDB } from '../config/database.js';
import Tenant from '../models/Tenant.js';
import Agent from '../models/Agent.js';

const DEMO_EMAIL = 'demo@example.com';
const MODEL = process.env.SEED_MODEL || 'claude-opus-5';

async function seed() {
  await connectDB();

  let tenant = await Tenant.findOne({ contactEmail: DEMO_EMAIL });
  if (!tenant) {
    tenant = await Tenant.create({
      companyName: 'Demo Co',
      contactEmail: DEMO_EMAIL,
      subscriptionStatus: 'active',
      monthlyTokenLimit: 100000,
    });
    console.log('✓ Created demo tenant');
  } else {
    console.log('• Demo tenant already exists');
  }

  let agent = await Agent.findOne({ tenant: tenant._id });
  const systemPrompt =
    'You are a friendly, concise customer-support assistant for Demo Co. ' +
    'Answer in a warm, helpful tone. Keep replies short unless asked for detail. ' +
    'If you do not know something, say so and offer to connect the user with a human.';
  const knowledgeBase =
    'Demo Co sells eco-friendly office supplies. ' +
    'Business hours are Mon–Fri, 9am–6pm. ' +
    'Shipping is free on orders over $50 and takes 3–5 business days. ' +
    'Returns are accepted within 30 days.';

  if (!agent) {
    agent = await Agent.create({
      tenant: tenant._id,
      name: 'Demo Assistant',
      systemPrompt,
      knowledgeBase,
      model: MODEL,
    });
    console.log('✓ Created demo agent');
  } else {
    agent.systemPrompt = systemPrompt;
    agent.knowledgeBase = knowledgeBase;
    agent.model = MODEL;
    agent.isActive = true;
    await agent.save();
    console.log('• Updated existing demo agent');
  }

  console.log('\n────────────────────────────────────────────');
  console.log('  Agent model      :', agent.model);
  console.log('  Public agent key :', tenant.publicApiKey);
  console.log('────────────────────────────────────────────');
  console.log('\nTest the widget in a browser:');
  console.log('  http://localhost:5000/demo.html?key=' + tenant.publicApiKey);
  console.log('\nEmbed snippet for a real site:');
  console.log(
    '  <script src="http://localhost:5000/widget.js" data-agent-id="' +
      tenant.publicApiKey +
      '" async></script>\n'
  );

  await disconnectDB();
}

seed().catch(async (err) => {
  console.error('Seed failed:', err);
  await disconnectDB();
  process.exit(1);
});
