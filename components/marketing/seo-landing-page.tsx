import {
  ArrowRight,
  Check,
  CircleCheckBig,
  FileText,
  ImageIcon,
  Play,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";

import { LandingAuthCta } from "@/components/marketing/landing-auth-actions";
import { LandingHeader } from "@/components/marketing/landing-header";
import { productExamples, type ProductExample } from "@/lib/marketing/product-examples";
import { publicOrigin } from "@/lib/marketing/public-origin";

type Feature = {
  title: string;
  description: string;
  icon: LucideIcon;
};

type Step = {
  eyebrow: string;
  title: string;
  description: string;
};

type Faq = {
  question: string;
  answer: string;
};

export type SeoLandingPageContent = {
  canonicalPath: string;
  eyebrow: string;
  title: string;
  description: string;
  proof: string;
  workflowLabel: string;
  workflow: readonly Step[];
  example?: ProductExample;
  features: readonly Feature[];
  featuresTitle: string;
  featuresDescription: string;
  faqs: readonly Faq[];
  relatedPages: readonly {
    title: string;
    description: string;
    href: string;
  }[];
  ctaTitle: string;
  ctaDescription: string;
};

export const seoPageContent = {
  carousel: {
    example: productExamples.carousel,
    canonicalPath: "/instagram-carousel-maker",
    eyebrow: "Instagram carousel maker",
    title: "Create Instagram carousels from your business context.",
    description:
      "Turn your product message into a complete carousel, review every slide, and keep the approved version in your library.",
    proof: "Business context → creative direction → human approval",
    workflowLabel: "A carousel is a complete post, not a loose set of slide ideas.",
    workflow: [
      {
        eyebrow: "Business context",
        title: "Give the work a real starting point",
        description:
          "Add your website and business details so the angle begins with your actual offer and audience.",
      },
      {
        eyebrow: "Creative direction",
        title: "Choose the story worth telling",
        description:
          "Review a carousel angle and its slide structure before it becomes a post for your library.",
      },
      {
        eyebrow: "Review",
        title: "Keep the final call with your team",
        description:
          "Approve the finished carousel and optional caption, then keep that version in your library.",
      },
    ],
    featuresTitle: "A clearer route from an idea to a finished carousel.",
    featuresDescription:
      "The carousel workflow keeps the message, slides, and review in one place.",
    features: [
      {
        title: "Start from your offer",
        description:
          "Use business context to ground each carousel in what you actually sell and who it is for.",
        icon: FileText,
      },
      {
        title: "Review the whole sequence",
        description:
          "Evaluate the finished carousel as one coherent sequence before you download it.",
        icon: ImageIcon,
      },
      {
        title: "Download the approved version",
        description:
          "Keep the optional caption with the slides and download the carousel after approval.",
        icon: CircleCheckBig,
      },
    ],
    faqs: [
      {
        question: "What does an Instagram carousel maker do?",
        answer:
          "It helps you turn one business idea into a sequence of slides that works together as a single Instagram post.",
      },
      {
        question: "Can I review a carousel before I download it?",
        answer:
          "Yes. Vidmake keeps the carousel in review so you can approve the creative before you download it.",
      },
      {
        question: "Do I need to write a caption?",
        answer:
          "No. Captions are optional, and a blank caption stays blank on the saved carousel.",
      },
    ],
    relatedPages: [
      {
        title: "AI video generator for mobile apps",
        description: "Keep App Store previews and TikTok/Reels social videos cleanly separated.",
        href: "/blog/ai-video-generator-for-mobile-apps",
      },
      {
        title: "TikTok slideshow view data",
        description: "28 verified slideshows, 234M views, and what the numbers do and do not show.",
        href: "/blog/tiktok-slideshow-view-data",
      },
      {
        title: "Readable video text",
        description: "Review contrast, text density and a phone preview before sharing a visual explanation.",
        href: "/guides/readable-video-text",
      },
      {
        title: "AI UGC video generator",
        description: "Create short-form mobile app hooks and demos alongside your carousel workflow.",
        href: "/ai-ugc-video-generator",
      },
      {
        title: "SaaS content marketing guide",
        description: "Turn product knowledge into a weekly content pipeline.",
        href: "/guides/saas-content-marketing",
      },
    ],
    ctaTitle: "Start your next carousel from the business behind it.",
    ctaDescription:
      "Set up your business context, review a complete carousel, and download the version you approve.",
  },
  video: {
    example: productExamples.video,
    canonicalPath: "/ai-ugc-video-generator",
    eyebrow: "AI UGC video generator for mobile apps",
    title: "Create AI UGC videos for your mobile app or digital product.",
    description:
      "Turn your iOS or Android app into viral TikTok, Reels, and Shorts hooks, talking cutout explainers, and hook-to-app-screen cutaways — also supporting SaaS and web apps.",
    proof: "Mobile app brief and reference → creator hook → real iPhone/Android demo cutaway",
    workflowLabel: "Start from a proven mobile app hook or cutout reference, pair it with your real iOS or Android screen recording, and review every second before export.",
    workflow: [
      {
        eyebrow: "Set direction",
        title: "Describe the video you need",
        description:
          "Start with a focused prompt that names the audience, message, setting, and footage direction you want to explore.",
      },
      {
        eyebrow: "Add a reference",
        title: "Bring the right visual context",
        description:
          "Attach compatible image or video reference media when it gives the generation a more specific creative starting point.",
      },
      {
        eyebrow: "Keep the output",
        title: "Use the finished video in your workflow",
        description:
          "Completed generations are saved to your account so your team can keep working with the result.",
      },
    ],
    featuresTitle: "Turn a product message into a reviewable video concept.",
    featuresDescription:
      "Start with a real product message, guide the generated footage, and keep the finished asset available for review in AI Studio.",
    features: [
      {
        title: "A prompt with purpose",
        description:
          "Describe the video you want to create instead of starting from an empty editing timeline.",
        icon: FileText,
      },
      {
        title: "Reference-aware creation",
        description:
          "Add an image or video reference where it makes the intended creative direction easier to communicate.",
        icon: ImageIcon,
      },
      {
        title: "Saved results",
        description:
          "Keep finished generations in your account instead of losing the output when the session ends.",
        icon: Play,
      },
    ],
    faqs: [
      {
        question: "What is an AI UGC video generator?",
        answer:
          "It is a tool for creating short-form, creator-style footage from a written brief. Optional compatible reference media can give the generation more specific visual context.",
      },
      {
        question: "What should I include in an AI UGC video prompt?",
        answer:
          "Name the audience, the message they should understand, the setting, the action or mood to show, and any constraints that matter. A focused brief gives the generation a clearer direction than a broad request for a viral video.",
      },
      {
        question: "Can I use reference media when creating a video?",
        answer:
          "Yes. AI Studio supports compatible image and video references so you can provide more visual context for a generation.",
      },
      {
        question: "Can generated footage replace a real product demonstration?",
        answer:
          "No. Use a real recording or genuine supplied product visual when viewers need proof of a feature. Generated footage can introduce an idea, but it can invent screens, wording, or behavior and should not be presented as evidence of a product capability.",
      },
      {
        question: "Where do finished videos go?",
        answer:
          "Finished generations are saved to your account for use in the rest of your Vidmake workflow.",
      },
      {
        question: "Can I try AI video generation before choosing a paid plan?",
        answer:
          "No — Vidmake is paid-only and does not offer a free trial. Plans start at $29 a month (Starter $29, Growth $49, Startup $99) with shared monthly AI credits. Review the pricing page for current plan details before you generate or export work for a campaign.",
      },
    ],
    relatedPages: [
      {
        title: "AI video generator for mobile apps",
        description: "Separate App Store previews from scroll-stopping TikTok and Reels UGC hooks.",
        href: "/blog/ai-video-generator-for-mobile-apps",
      },
      {
        title: "TikTok slideshow view data",
        description: "28 verified slideshows, 234M views, and what drives mobile app discovery.",
        href: "/blog/tiktok-slideshow-view-data",
      },
      {
        title: "Mobile app marketing guide",
        description: "Build a launch sequence that helps iOS and Android users understand your app.",
        href: "/guides/mobile-app-marketing",
      },
      {
        title: "Founder videos made with Vidmake",
        description: "Two public YouTube videos from the brand series, with the titles YouTube returns.",
        href: "/case-studies/ai-ugc-video-generator-saas-founders",
      },
      {
        title: "UGC video generator examples",
        description: "A gallery of the YouTube files, Instagram reels, and Clara TikTok videos.",
        href: "/blog/ugc-video-generator-examples",
      },
      {
        title: "How to create UGC videos with AI",
        description: "Brief, generate, review, and download, with one example from the same series.",
        href: "/guides/how-to-create-ugc-videos-with-ai",
      },
      {
        title: "Turn a product demo into a short video",
        description: "Choose one genuine app action, write its opening and review a complete edit.",
        href: "/guides/product-demo-to-short-video",
      },
      {
        title: "Make on-screen text readable",
        description: "Check contrast, placement and reading time in the exported video.",
        href: "/guides/readable-video-text",
      },
      {
        title: "Instagram carousel maker",
        description: "Create a companion carousel when a message needs more explanation.",
        href: "/instagram-carousel-maker",
      },
      {
        title: "AI social media manager",
        description: "See how generation fits into a wider content workflow.",
        href: "/ai-social-media-manager",
      },
      {
        title: "Pricing and paid plans",
        description: "Vidmake is paid-only (no free trial). Review Starter ($29/mo), Growth ($49/mo), and Startup ($99/mo) plans and monthly credits.",
        href: "/pricing",
      },
    ],
    ctaTitle: "Give your next video a clear creative starting point.",
    ctaDescription:
      "Open AI Studio, set the direction, add reference media where useful, and create a short-form video.",
  },
  startups: {
    canonicalPath: "/social-media-marketing-for-startups",
    eyebrow: "Social media marketing for startups",
    title: "Build a social routine your startup can actually keep.",
    description:
      "Turn what your company knows into a consistent mix of short videos, text-led posts, and carousels that your team reviews before publishing.",
    proof: "One offer → several useful formats → a repeatable publishing rhythm",
    workflowLabel: "The aim is a routine your team can maintain, not a one-off burst of posts.",
    workflow: [
      {
        eyebrow: "Choose one message",
        title: "Start with a customer question",
        description:
          "Pick one idea your audience needs help understanding: a problem, an outcome, a process, or a useful point of view.",
      },
      {
        eyebrow: "Match the format",
        title: "Make the message fit the medium",
        description:
          "Use a carousel when the explanation has steps, a short video when the hook needs movement, and text-led video when the point needs clarity.",
      },
      {
        eyebrow: "Review and repeat",
        title: "Create a pace your team can sustain",
        description:
          "Keep a review step before publishing, then use the approved work to build a consistent weekly content rhythm.",
      },
    ],
    featuresTitle: "A content system for teams with limited time.",
    featuresDescription:
      "Vidmake keeps the strategy brief, creative work, and approval decision close enough to move quickly without losing judgment.",
    features: [
      {
        title: "Work from what you know",
        description:
          "Start from your company context so posts explain the offer, customer, and category you actually understand.",
        icon: FileText,
      },
      {
        title: "Use more than one format",
        description:
          "Choose the content form that gives each message the best chance to be understood.",
        icon: ImageIcon,
      },
      {
        title: "Keep an approval step",
        description:
          "Move faster while preserving a final decision by someone who knows the product and audience.",
        icon: CircleCheckBig,
      },
    ],
    faqs: [
      {
        question: "How often should a startup post on social media?",
        answer:
          "Choose a frequency your team can maintain with useful, reviewed work. A consistent routine built around real customer questions is more practical than a large burst that cannot continue.",
      },
      {
        question: "What should a startup post about?",
        answer:
          "Start with the questions, problems, proof points, and working methods that help a potential customer understand what your company does.",
      },
      {
        question: "Which social format should I use?",
        answer:
          "Use the format that suits the message. A carousel can explain a sequence, a short video can make a hook immediate, and a text-led video can make a concise point readable.",
      },
    ],
    relatedPages: [
      {
        title: "Instagram carousel maker",
        description: "Use a carousel when your idea needs a clear sequence of slides.",
        href: "/instagram-carousel-maker",
      },
      {
        title: "AI social media manager",
        description: "See the content workflow that supports a repeatable routine.",
        href: "/ai-social-media-manager",
      },
      {
        title: "Marketing for startups guide",
        description: "Choose the message before choosing the channel.",
        href: "/guides/marketing-for-startups",
      },
    ],
    ctaTitle: "Make the next post easier to begin and easier to approve.",
    ctaDescription:
      "Start with your business context, choose a format for one useful message, and build the routine from there.",
  },
  manager: {
    example: productExamples.manager,
    canonicalPath: "/ai-social-media-manager",
    eyebrow: "AI social media manager",
    title: "Keep social content moving without losing the human decision.",
    description:
      "Vidmake brings business context, creative formats, and review into one workspace so your team can create the asset and keep the version they approve.",
    proof: "Business context → content formats → human review",
    workflowLabel: "The work stays connected from the first business brief to the reviewed asset.",
    workflow: [
      {
        eyebrow: "Context",
        title: "Start from the business, not a blank prompt",
        description:
          "Use your website and business details to establish the offer and audience behind the content work.",
      },
      {
        eyebrow: "Creation",
        title: "Choose the right content format",
        description:
          "Work with carousel, hook-video, and text-led video formats in the same Vidmake studio.",
      },
      {
        eyebrow: "Decision",
        title: "Review before a post moves forward",
        description:
          "Keep the media and copy with the person who decides which version to keep.",
      },
    ],
    featuresTitle: "A content workflow that leaves room for judgment.",
    featuresDescription:
      "Use AI to move the creative process forward while your team retains control of the finished asset.",
    features: [
      {
        title: "One working context",
        description:
          "Keep the business information that shapes your content close to the creative work it informs.",
        icon: FileText,
      },
      {
        title: "Format flexibility",
        description:
          "Use a video, text-led video, or carousel when each message calls for a different way to explain it.",
        icon: ImageIcon,
      },
      {
        title: "Human approval",
        description:
          "Review the output and keep the version that represents the business.",
        icon: CircleCheckBig,
      },
    ],
    faqs: [
      {
        question: "What does an AI social media manager do?",
        answer:
          "It helps a team create formats, review the work, and keep a finished asset they can download.",
      },
      {
        question: "Does Vidmake replace the person managing social media?",
        answer:
          "Vidmake supports the content workflow. The team still decides which ideas represent the business and which file to keep.",
      },
      {
        question: "Can I use the same business context across formats?",
        answer:
          "Yes. The workspace uses your business context as a shared starting point for the content formats you choose to create.",
      },
    ],
    relatedPages: [
      {
        title: "AI video generator for mobile apps",
        description: "Compare App Store previews with native TikTok and Reels creator hooks.",
        href: "/blog/ai-video-generator-for-mobile-apps",
      },
      {
        title: "TikTok slideshow view data",
        description: "28 verified slideshows, 234M views, and practical takeaways for app founders.",
        href: "/blog/tiktok-slideshow-view-data",
      },
      {
        title: "A practical weekly content plan",
        description: "Turn customer questions into useful posts using a filled example and copyable brief.",
        href: "/guides/saas-content-marketing",
      },
      {
        title: "Social media marketing for startups",
        description: "Turn the workflow into a sustainable founder-led content routine.",
        href: "/social-media-marketing-for-startups",
      },
      {
        title: "AI UGC video generator",
        description: "Create short-form video as part of the larger content process.",
        href: "/ai-ugc-video-generator",
      },
      {
        title: "SaaS marketing guide",
        description: "Build a repeatable system for explaining the product and earning attention.",
        href: "/guides/saas-marketing",
      },
    ],
    ctaTitle: "Bring your social content work into one focused workspace.",
    ctaDescription:
      "Add the business context, choose the format, and review the result before you download it.",
  },
} satisfies Record<string, SeoLandingPageContent>;

function toJsonLd(content: SeoLandingPageContent) {
  return JSON.stringify({
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "SoftwareApplication",
        name: "Vidmake",
        applicationCategory: "BusinessApplication",
        operatingSystem: "Web",
        url: `${publicOrigin}${content.canonicalPath}`,
        description: content.description,
      },
      {
        "@type": "FAQPage",
        mainEntity: content.faqs.map((faq) => ({
          "@type": "Question",
          name: faq.question,
          acceptedAnswer: {
            "@type": "Answer",
            text: faq.answer,
          },
        })),
      },
    ],
  }).replace(/</g, "\\u003c");
}

export function SeoLandingPage({
  content,
}: {
  content: SeoLandingPageContent;
}) {
  return (
    <main className="instagram-theme min-h-screen overflow-x-hidden bg-background text-foreground">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: toJsonLd(content) }}
      />
      <LandingHeader initialHasSession={false} />

      <section className="relative overflow-hidden px-4 pb-18 pt-28 sm:px-6 sm:pb-24 sm:pt-36 lg:px-8 lg:pb-28">
        <div className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[470px] bg-[radial-gradient(ellipse_65%_50%_at_50%_0%,rgba(255,107,69,0.14),transparent_76%)]" />
        <div className="mx-auto grid max-w-[1200px] items-center gap-12 lg:grid-cols-[1.05fr_0.95fr] lg:gap-18">
          <div className="max-w-3xl">
            <p className="inline-flex items-center rounded-full border border-primary/35 bg-primary/[0.08] px-3 py-1.5 text-xs font-semibold text-primary shadow-sm">
              {content.eyebrow}
            </p>
            <h1 className="mt-6 text-4xl font-semibold leading-[0.98] tracking-[-0.05em] text-foreground-strong sm:text-5xl lg:text-6xl">
              {content.title}
            </h1>
            <p className="mt-6 max-w-2xl text-base leading-7 text-muted sm:text-lg sm:leading-8">
              {content.description}
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
              <LandingAuthCta
                className="group inline-flex h-12 items-center justify-center rounded-full bg-primary px-6 text-base font-semibold text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                initialHasSession={false}
              />
              <Link
                href="#workflow"
                className="inline-flex h-12 items-center justify-center rounded-full border border-border bg-card px-6 text-base font-semibold text-foreground-strong transition-colors hover:border-primary/60 hover:bg-card-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                See the workflow
              </Link>
            </div>
          </div>

          <div className="relative mx-auto w-full max-w-[520px]">
            <div className="absolute -inset-5 -z-10 rounded-[42px] bg-primary/[0.07] blur-2xl" />
            <div className="overflow-hidden rounded-[26px] border border-border bg-card shadow-floating">
              <div className="border-b border-border bg-card-muted/70 px-5 py-4 sm:px-6">
                <div className="flex items-center justify-between gap-4">
                  <span className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">
                    Content route
                  </span>
                  <span className="size-2 rounded-full bg-primary shadow-[0_0_14px_rgba(255,107,69,0.95)]" aria-hidden="true" />
                </div>
                <p className="mt-2 text-sm font-medium leading-6 text-foreground-strong">
                  {content.proof}
                </p>
              </div>
              <ol className="divide-y divide-border px-5 sm:px-6">
                {content.workflow.map((step, index) => (
                  <li key={step.title} className="flex gap-4 py-5">
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/[0.1] text-xs font-bold text-primary">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted">
                        {step.eyebrow}
                      </p>
                      <p className="mt-1 text-sm font-semibold text-foreground-strong">
                        {step.title}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
              <div className="m-4 rounded-2xl border border-primary/20 bg-primary/[0.06] px-4 py-3 text-sm font-medium leading-6 text-foreground-strong sm:m-5">
                {content.workflowLabel}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="workflow" className="border-y border-border bg-card-muted/45 px-4 py-18 sm:px-6 sm:py-24 lg:px-8">
        <div className="mx-auto max-w-[1200px]">
          <div className="max-w-2xl">
            <p className="text-sm font-semibold text-primary">How it works</p>
            <h2 className="mt-3 text-3xl font-semibold leading-tight tracking-[-0.04em] text-foreground-strong sm:text-4xl">
              A working sequence that gives every decision its place.
            </h2>
          </div>
          <div className="mt-10 grid gap-4 lg:grid-cols-3">
            {content.workflow.map((step, index) => (
              <article key={step.title} className="rounded-[22px] border border-border bg-card p-6 shadow-card sm:p-7">
                <p className="font-mono text-xs font-bold text-primary">{String(index + 1).padStart(2, "0")}</p>
                <p className="mt-5 text-xs font-semibold uppercase tracking-[0.13em] text-muted">
                  {step.eyebrow}
                </p>
                <h3 className="mt-2 text-xl font-semibold tracking-[-0.025em] text-foreground-strong">
                  {step.title}
                </h3>
                <p className="mt-3 text-sm leading-6 text-muted">{step.description}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {content.example ? (
        <section id="worked-example" className="scroll-mt-24 border-y border-border bg-card-muted/30 px-4 py-14 sm:px-6 sm:py-18 lg:px-8">
          <div className="mx-auto max-w-[960px]">
            <p className="text-sm font-semibold text-primary">A practical example</p>
            <h2 className="mt-3 text-2xl font-semibold leading-tight tracking-[-0.025em] text-foreground-strong sm:text-3xl">{content.example.title}</h2>
            <p className="mt-4 text-base leading-7 text-muted">{content.example.introduction}</p>
            <div className="mt-7 grid gap-7 md:grid-cols-2">
              <div>
                <h3 className="font-semibold text-foreground-strong">Starting brief</h3>
                <p className="mt-3 whitespace-pre-wrap rounded-xl border border-border bg-card p-5 text-sm leading-7">{content.example.input}</p>
              </div>
              <div>
                <h3 className="font-semibold text-foreground-strong">Planned output</h3>
                <ol className="mt-3 list-decimal space-y-3 pl-5 text-sm leading-7">
                  {content.example.output.map((item) => <li key={item}>{item}</li>)}
                </ol>
              </div>
            </div>
            <h3 className="mt-7 font-semibold text-foreground-strong">What to review</h3>
            <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-7 text-muted">
              {content.example.review.map((item) => <li key={item}>{item}</li>)}
            </ul>
            <p className="mt-5 border-l-2 border-primary pl-4 text-sm leading-7 text-muted">{content.example.limits}</p>
          </div>
        </section>
      ) : null}

      <section className="px-4 py-18 sm:px-6 sm:py-24 lg:px-8">
        <div className="mx-auto grid max-w-[1200px] gap-10 lg:grid-cols-[0.85fr_1.15fr] lg:gap-16">
          <div>
            <p className="text-sm font-semibold text-primary">Built for the work</p>
            <h2 className="mt-3 text-3xl font-semibold leading-tight tracking-[-0.04em] text-foreground-strong sm:text-4xl">
              {content.featuresTitle}
            </h2>
            <p className="mt-5 max-w-xl text-base leading-7 text-muted">
              {content.featuresDescription}
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-1">
            {content.features.map((feature) => {
              const Icon = feature.icon;
              return (
                <article key={feature.title} className="flex gap-4 rounded-[20px] border border-border bg-card p-5 shadow-card">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/[0.1] text-primary">
                    <Icon className="size-5" aria-hidden="true" />
                  </span>
                  <div>
                    <h3 className="font-semibold text-foreground-strong">{feature.title}</h3>
                    <p className="mt-1.5 text-sm leading-6 text-muted">{feature.description}</p>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      <section className="border-y border-border bg-card-muted/45 px-4 py-18 sm:px-6 sm:py-24 lg:px-8">
        <div className="mx-auto grid max-w-[1200px] gap-10 lg:grid-cols-[0.72fr_1.28fr] lg:gap-16">
          <div>
            <p className="text-sm font-semibold text-primary">Questions, answered</p>
            <h2 className="mt-3 text-3xl font-semibold leading-tight tracking-[-0.04em] text-foreground-strong sm:text-4xl">
              What to expect from the workflow.
            </h2>
          </div>
          <div className="divide-y divide-border rounded-[22px] border border-border bg-card px-5 shadow-card sm:px-7">
            {content.faqs.map((faq) => (
              <details key={faq.question} className="group py-5">
                <summary className="flex cursor-pointer list-none items-start justify-between gap-5 text-base font-semibold text-foreground-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus [&::-webkit-details-marker]:hidden">
                  {faq.question}
                  <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary transition-transform duration-200 group-open:scale-150 motion-reduce:transition-none" aria-hidden="true" />
                </summary>
                <p className="mt-3 max-w-2xl pr-6 text-sm leading-6 text-muted">{faq.answer}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section className="px-4 py-18 sm:px-6 sm:py-24 lg:px-8">
        <div className="mx-auto max-w-[1200px]">
          <p className="text-sm font-semibold text-primary">Explore next</p>
          <div className="mt-3 flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
            <h2 className="max-w-2xl text-3xl font-semibold leading-tight tracking-[-0.04em] text-foreground-strong sm:text-4xl">
              Build the content path that fits the message.
            </h2>
            <Link href="/pricing" className="inline-flex shrink-0 items-center gap-2 text-sm font-semibold text-primary hover:text-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">
              View pricing <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </div>
          <div className="mt-8 grid gap-4 md:grid-cols-2">
            {content.relatedPages.map((page) => (
              <Link key={page.href} href={page.href} className="group rounded-[22px] border border-border bg-card p-6 shadow-card transition-[transform,border-color,box-shadow] hover:-translate-y-0.5 hover:border-primary/60 hover:shadow-floating focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">
                <h3 className="text-lg font-semibold text-foreground-strong">{page.title}</h3>
                <p className="mt-2 max-w-md text-sm leading-6 text-muted">{page.description}</p>
                <span className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-primary">
                  Explore the workflow <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="px-4 pb-18 sm:px-6 sm:pb-24 lg:px-8">
        <div className="mx-auto max-w-[1200px] overflow-hidden rounded-[28px] border border-primary/30 bg-[linear-gradient(130deg,rgba(255,107,69,0.18),rgba(255,107,69,0.05)_58%,rgba(255,255,255,0.02))] px-6 py-10 shadow-floating sm:px-10 sm:py-14 lg:px-14">
          <Check className="size-6 text-primary" aria-hidden="true" />
          <h2 className="mt-5 max-w-3xl text-3xl font-semibold leading-tight tracking-[-0.04em] text-foreground-strong sm:text-4xl">
            {content.ctaTitle}
          </h2>
          <p className="mt-4 max-w-2xl text-base leading-7 text-muted">{content.ctaDescription}</p>
          <div className="mt-8">
            <LandingAuthCta
              className="group inline-flex h-12 items-center justify-center rounded-full bg-primary px-6 text-base font-semibold text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              initialHasSession={false}
            />
          </div>
        </div>
      </section>
    </main>
  );
}
