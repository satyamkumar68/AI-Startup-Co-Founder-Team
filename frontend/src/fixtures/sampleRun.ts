import type { RunDetail } from '../types';

export function createSampleRun(idea?: string): RunDetail {
  return {
    run_id: 'sample-preview',
    idea:
      idea?.trim() ||
      'AI voice receptionist for dental clinics that triages emergencies and syncs with EHR',
    status: 'completed',
    created_at: new Date().toISOString(),
    completed_at: new Date().toISOString(),
    total_tokens: 18450,
    total_cost_usd: 0.048,
    telemetry: {
      latency_sec: 34.2,
      tokens: { prompt: 12100, completion: 6350, total: 18450 },
      cost_usd: 0.048,
      retries: 0,
      schema_repairs: 0,
      fallback_count: 0,
    },
    market: {
      tam: {
        value: '$4.8B',
        unit: 'USD',
        estimated: false,
        is_assumption: true,
        notes: 'North America healthcare communications and practice automation software',
        source_url: 'https://www.grandviewresearch.com/industry-analysis/dental-practice-management-software-market',
      },
      sam: {
        value: '$820M',
        unit: 'USD',
        estimated: true,
        is_assumption: true,
        notes: 'Dental and specialty ambulatory clinics in North America',
        source_url: 'https://www.ada.org/resources/research',
      },
      som: {
        value: '$14.2M',
        unit: 'USD',
        estimated: true,
        is_assumption: true,
        notes: 'Year 1 capture target at 1,800 clinics ($650/mo average)',
        source_url: undefined,
      },
      competitors: [
        {
          name: 'NexHealth',
          description: 'Patient experience platform with direct EHR sync.',
          strengths: ['Deep Dentrix and Eaglesoft integrations', 'Broad clinic footprint'],
          weaknesses: ['No live voice telephony automation', 'High onboarding cost'],
          url: 'https://www.nexhealth.com',
        },
        {
          name: 'Weave Communications',
          description: 'All-in-one VoIP and messaging platform for healthcare practices.',
          strengths: ['Established VoIP hardware distribution', 'Public market presence'],
          weaknesses: ['Lacks AI emergency triage', 'Multi-year hardware contracts'],
          url: 'https://www.getweave.com',
        },
        {
          name: 'Bland AI',
          description: 'General programmable phone agent developer API.',
          strengths: ['Low call latency', 'Flexible developer APIs'],
          weaknesses: ['No prebuilt HIPAA workflows', 'No dental EHR connectors'],
          url: 'https://www.bland.ai',
        },
        {
          name: 'TrueLark',
          description: 'Automated text and voice booking for dental and wellness.',
          strengths: ['Dental appointment scheduling flows', 'SMS follow-ups'],
          weaknesses: ['Limited acute trauma escalation', 'Complex setup'],
        },
        {
          name: 'DentalXChange',
          description: 'Dental EDI claims and eligibility clearinghouse.',
          strengths: ['Deep payer connectivity', 'High practice trust'],
          weaknesses: ['No inbound voice automation', 'Legacy UX'],
        },
      ],
      trends: [
        'Dental front-desk staffing shortages have increased missed inbound calls after 5 PM.',
        'Over 35% of high-value cosmetic and emergency appointments go to voicemail.',
        'Practices increasingly prefer software-only SIP integrations over legacy VoIP hardware.',
      ],
      risks: [
        'Strict HIPAA Business Associate Agreement (BAA) required for audio and transcripts.',
        'Proprietary dental EHR APIs enforce tight rate limits and schema quirks.',
        'Clinic owners hesitate to trust autonomous voice agents for clinical pain triage.',
      ],
      sources: [
        'https://www.grandviewresearch.com/industry-analysis/dental-practice-management-software-market',
        'https://www.ada.org/resources/research',
      ],
    },
    prd: {
      problem_statement:
        'Dental clinics lose an estimated $64,000 annually due to unanswered after-hours calls and front-desk staffing bottlenecks.',
      mvp_scope:
        'Strict 8-week build for 2 engineers focused solely on inbound SIP voice handling, EHR slot locking, and acute trauma escalation.',
      personas: [
        {
          name: 'Dr. Sarah Lin',
          role: 'Practice Owner & Lead Dentist',
          pain_points: [
            'Receives after-hours emergency calls during personal time',
            'Losing high-LTV new patients to competitors when calls hit voicemail',
          ],
          goals: [
            'Zero missed acute emergencies',
            'Full hygiene and restorative schedule without hiring extra staff',
          ],
        },
        {
          name: 'Elena Rostova',
          role: 'Front Office Coordinator',
          pain_points: [
            'Repetitive rescheduling calls interrupt in-clinic check-ins',
            'Manual EHR entry errors',
          ],
          goals: [
            'Automate routine booking inquiries',
            'Focus on in-clinic patient experience',
          ],
        },
      ],
      features: [
        {
          name: 'Twilio SIP WebSocket Inbound Gateway',
          priority: 'P0',
          description: 'Sub-800ms streaming voice loop with barge-in interruption support.',
        },
        {
          name: 'Dentrix & Curve Dental Calendar Sync',
          priority: 'P0',
          description: 'Direct appointment writeback with double-booking lock.',
        },
        {
          name: 'Acute Emergency Keyword Escalation',
          priority: 'P0',
          description: 'Instant warm transfer to on-call dentist mobile on acute trauma.',
        },
        {
          name: 'Automated SMS Appointment Confirmation',
          priority: 'P1',
          description: 'Patient receives SMS booking confirmation with calendar link.',
        },
        {
          name: 'Insurance Eligibility Pre-Check',
          priority: 'P2',
          description: 'Optional payer eligibility verification during call.',
        },
      ],
      user_stories: [
        'As a patient with severe tooth pain at 9 PM, I want immediate triage routing so that I reach the on-call dentist quickly.',
        'As a front-desk coordinator, I want AI-booked slots written directly into Dentrix so that calendars stay conflict-free.',
        'As a practice owner, I want daily missed-call recovery reports so that I can verify ROI.',
      ],
      success_metrics: [
        'Median voice turn latency under 1.2 seconds',
        'Greater than 90% booking completion without human intervention',
        '100% immediate transfer on acute trauma triggers',
      ],
    },
    architecture: {
      diagram_mermaid:
        'flowchart TD\n  Patient["Patient Caller"] -->|Inbound SIP| TwilioGateway["Twilio Media Gateway"]\n  TwilioGateway -->|Audio Stream| VoiceWorker["FastAPI Voice Worker"]\n  VoiceWorker -->|Triage & Intent| VoiceLLM["Streaming LLM Engine"]\n  VoiceWorker -->|Slot Sync| EHRAdapter["EHR Connector Service"]\n  EHRAdapter -->|Lock Slot| PostgresDB[("Supabase PostgreSQL")]',
      data_model:
        'Clinics (id, name, ehr_type, on_call_phone) -> Calls (id, clinic_id, caller_hash, triage_level, status) -> Appointments (id, call_id, slot_ts, ehr_ref)',
      scalability_notes:
        'Stateless FastAPI audio workers scale horizontally behind an ALB on AWS ECS Fargate; Redis handles distributed slot locking.',
      stack: [
        {
          category: 'Telephony',
          technology: 'Twilio Media Streams',
          justification: 'Bidirectional low-jitter WebSocket audio streams.',
        },
        {
          category: 'Backend',
          technology: 'Python FastAPI',
          justification: 'High-concurrency async WebSockets and typed Pydantic validation.',
        },
        {
          category: 'Database',
          technology: 'PostgreSQL (Neon / Supabase)',
          justification: 'ACID transactions for appointment slot locking.',
        },
        {
          category: 'Cache / Lock',
          technology: 'Serverless Redis (Upstash)',
          justification: 'Ephemeral session state and distributed booking locks.',
        },
      ],
      components: [
        {
          name: 'Voice Ingestion Gateway',
          responsibility: 'Terminates SIP streams and streams PCM frames to ASR/LLM loop.',
          technologies: ['Twilio', 'WebSockets'],
        },
        {
          name: 'EHR Sync Adapter',
          responsibility: 'Normalizes Dentrix/Curve schedules and enforces concurrency locks.',
          technologies: ['FastAPI', 'Redis'],
        },
      ],
      monthly_cost_estimate: {
        total_usd: 164.2,
        breakdown: {
          'Twilio SIP & Voice Minutes': 45.0,
          'Managed Web Service & Workers': 64.8,
          'Managed Serverless PostgreSQL': 25.0,
          'LLM Inference API Tokens': 29.4,
        },
        assumptions: [
          'Sized for 50 pilot clinics averaging 400 inbound minutes per month',
          'Pricing pinned from catalog data/cloud_pricing.json',
        ],
        estimate_unverified: false,
      },
      risks: [
        'Cellular packet loss during calls requires jitter buffering and clean reconnects.',
        'Third-party EHR downtime requires queue-backed retry and fallback notification.',
      ],
    },
    pitch: {
      slides: [
        {
          slide_number: 1,
          title: 'AI Voice Receptionist for Dental Clinics',
          bullets: [
            'Zero missed calls, instant EHR booking, and 24/7 emergency patient triage.',
            'Built for independent and multi-location dental practices.',
          ],
          speaker_notes: 'Open with the core missed-call revenue leak at front desks.',
        },
        {
          slide_number: 2,
          title: 'The Problem: The $64,000 Voicemail Leak',
          bullets: [
            '38% of new patient calls after hours hit voicemail.',
            'Front-desk teams spend 4+ hours daily on repetitive scheduling calls.',
            'Callers who reach voicemail immediately call the next clinic on Google.',
          ],
          speaker_notes: 'Quantify lost lifetime patient value per missed call.',
        },
        {
          slide_number: 3,
          title: 'The Solution: Autonomous Clinical Front Desk',
          bullets: [
            'Answers within two rings with natural conversational latency under 800ms.',
            'Writes confirmed slots directly into Dentrix and Curve Dental.',
            'Escalates acute pain trauma straight to the on-call dentist.',
          ],
          speaker_notes: 'Contrast direct EHR writeback with generic voicemail bots.',
        },
        {
          slide_number: 4,
          title: 'Market Opportunity: $820M Serviceable Market',
          bullets: [
            '190,000+ practicing dentists across North America.',
            '$4.8B TAM in healthcare communications software.',
            'Year 1 target: 1,800 clinics ($14.2M SOM).',
          ],
          speaker_notes: 'Walk through top-down TAM and bottom-up clinic math.',
        },
        {
          slide_number: 5,
          title: 'Business Model: 84% Gross Margin Practice SaaS',
          bullets: [
            '$499/mo solo practice tier including 1,000 inbound minutes.',
            '$899/mo multi-provider group tier with multi-chair calendar sync.',
            'Unit inference + telephony cost of $0.042/minute.',
          ],
          speaker_notes: 'Show immediate ROI: 1 recovered crown patient pays for a year.',
        },
        {
          slide_number: 6,
          title: 'Go-To-Market Strategy',
          bullets: [
            'Partner listings in Dentrix and Curve Dental marketplaces.',
            '14-day live missed-call recovery trial for metro dental groups.',
            'Referral incentives via regional dental study clubs.',
          ],
          speaker_notes: 'Highlight low-CAC marketplace distribution.',
        },
        {
          slide_number: 7,
          title: 'Competitive Landscape & Moat',
          bullets: [
            'Purpose-built dental procedure and emergency triage ontology.',
            'Bidirectional EHR slot locking prevents double-booked chairs.',
            'HIPAA BAA posture out of the box.',
          ],
          speaker_notes: 'Explain why horizontal voice APIs fall short in clinics.',
        },
        {
          slide_number: 8,
          title: '8-Week MVP Execution Plan',
          bullets: [
            'Weeks 1-3: Twilio Media Streams + real-time triage pipeline.',
            'Weeks 4-6: Dentrix calendar sync + Redis concurrency locking.',
            'Weeks 7-8: Pilot deployment across 10 partner practices.',
          ],
          speaker_notes: 'Demonstrate capital-efficient 2-engineer scope.',
        },
        {
          slide_number: 9,
          title: 'Unit Economics & Cloud Run Rate',
          bullets: [
            '$164.20/mo baseline cloud infrastructure for 50 pilot clinics.',
            'Break-even at just 8 paying dental practices.',
            'Payback period under 30 days on outbound pilots.',
          ],
          speaker_notes: 'Connect architecture cost estimate directly to SaaS margins.',
        },
        {
          slide_number: 10,
          title: 'The Ask & 18-Month Milestones',
          bullets: [
            'Raising $1.5M Seed to scale EHR connectors and clinic onboarding.',
            '55% engineering & HIPAA compliance, 35% GTM, 10% ops.',
            'Target: 500 clinics and $3.5M ARR in 18 months.',
          ],
          speaker_notes: 'Close clearly on use of funds and measurable milestones.',
        },
      ],
    },
    scores: {
      market: [8.6],
      prd: [8.8],
      architecture: [8.9],
      pitch: [8.7],
    },
    debate_messages: [
      {
        round: 1,
        from_agent: 'Tech Architect',
        to_agent: 'Product Manager',
        content: {
          issues: ['Initial PRD proposed live credit card capture over phone audio.'],
          suggestions: ['Defer phone payments to SMS payment links to stay outside PCI-DSS audio scope.'],
          verdict: 'PRD trimmed to 3 P0 features within 8-week boundary.',
        },
      },
      {
        round: 1,
        from_agent: 'CEO Critic',
        to_agent: 'Market Analyst',
        content: {
          issues: ['Year-1 SOM assumptions lacked explicit unit price backing.'],
          suggestions: ['Mark SOM as explicit assumption and anchor TAM/SAM to Grand View & ADA citations.'],
          verdict: 'Citations updated and SOM flagged as derived assumption.',
        },
      },
      {
        round: 2,
        from_agent: 'Market Analyst',
        to_agent: 'Pitch Writer',
        content: {
          issues: ['Business model slide lacked competitor pricing anchor.'],
          suggestions: ['Benchmark practice SaaS tiers against Weave and NexHealth monthly pricing.'],
          verdict: 'Slide 5 updated with SaaS tier unit economics.',
        },
      },
    ],
    fact_check: {
      verified_count: 0,
      assumption_count: 4,
      unverified_count: 0,
      flagged_claims: [],
      audit_records: [
        {
          claim: 'Total Addressable Market (TAM)',
          value: '$4.8B',
          source: 'https://www.grandviewresearch.com/industry-analysis/dental-practice-management-software-market',
          status: 'SAMPLE ASSUMPTION',
          date: '2026-11-12',
        },
        {
          claim: 'Serviceable Addressable Market (SAM)',
          value: '$820M',
          source: 'https://www.ada.org/resources/research',
          status: 'SAMPLE ASSUMPTION',
          date: '2026-11-12',
        },
        {
          claim: 'Serviceable Obtainable Market (SOM)',
          value: '$14.2M',
          source: 'None (Derived)',
          status: 'EXPLICIT ASSUMPTION',
          date: '2026-11-12',
        },
        {
          claim: 'Monthly Cloud Cost Total',
          value: '$164.20/mo',
          source: 'data/cloud_pricing.json',
          status: 'SAMPLE ASSUMPTION',
          date: '2026-11-12',
        },
      ],
    },
  };
}
