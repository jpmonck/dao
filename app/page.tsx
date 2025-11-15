import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { MessageSquare, Mic, TrendingUp, Users } from 'lucide-react';

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 to-slate-100">
      {/* Navigation */}
      <nav className="border-b bg-white/80 backdrop-blur-sm">
        <div className="container mx-auto flex h-16 items-center justify-between px-4">
          <div className="flex items-center gap-2">
            <div className="text-2xl font-bold text-slate-900">道</div>
            <div className="text-sm text-slate-600">Dao</div>
          </div>
          <div className="flex items-center gap-4">
            <Link href="/auth/login">
              <Button variant="ghost">Login</Button>
            </Link>
            <Link href="/auth/sign-up">
              <Button>Start Learning</Button>
            </Link>
          </div>
        </div>
      </nav>

      {/* Hero Section */}
      <section className="container mx-auto px-4 py-24 text-center">
        <h1 className="mb-6 text-balance text-5xl font-bold tracking-tight text-slate-900 md:text-6xl">
          Master Beijing Mandarin
          <br />
          <span className="text-blue-600">Like a Native Speaker</span>
        </h1>
        <p className="mx-auto mb-8 max-w-2xl text-pretty text-lg text-slate-600">
          Learn authentic Mandarin with AI-powered conversations, real-time
          pronunciation feedback, and adaptive lessons tailored to your progress.
          From formal business Chinese to casual street talk.
        </p>
        <div className="flex flex-col items-center justify-center gap-4 sm:flex-row">
          <Link href="/auth/sign-up">
            <Button size="lg" className="w-full sm:w-auto">
              Begin Your Journey
            </Button>
          </Link>
          <Link href="#features">
            <Button size="lg" variant="outline" className="w-full sm:w-auto">
              Learn More
            </Button>
          </Link>
        </div>
      </section>

      {/* Features Section */}
      <section id="features" className="container mx-auto px-4 py-16">
        <h2 className="mb-12 text-center text-3xl font-bold text-slate-900">
          Why Choose Dao?
        </h2>
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-4">
          <Card className="border-slate-200">
            <CardContent className="pt-6">
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-lg bg-blue-100">
                <MessageSquare className="h-6 w-6 text-blue-600" />
              </div>
              <h3 className="mb-2 text-xl font-semibold text-slate-900">
                Real Conversations
              </h3>
              <p className="text-slate-600">
                Practice speaking with AI tutors that adapt to your level and
                provide instant feedback on your pronunciation and tone.
              </p>
            </CardContent>
          </Card>

          <Card className="border-slate-200">
            <CardContent className="pt-6">
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-lg bg-green-100">
                <Mic className="h-6 w-6 text-green-600" />
              </div>
              <h3 className="mb-2 text-xl font-semibold text-slate-900">
                Authentic Accents
              </h3>
              <p className="text-slate-600">
                Learn with pristine Beijing pronunciation. Get detailed analysis
                on your tones, rhythm, and accent accuracy.
              </p>
            </CardContent>
          </Card>

          <Card className="border-slate-200">
            <CardContent className="pt-6">
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-lg bg-purple-100">
                <Users className="h-6 w-6 text-purple-600" />
              </div>
              <h3 className="mb-2 text-xl font-semibold text-slate-900">
                Multiple Speaking Styles
              </h3>
              <p className="text-slate-600">
                Master formal business Chinese, casual conversations, local slang,
                and everything in between - just like real Chinese speakers.
              </p>
            </CardContent>
          </Card>

          <Card className="border-slate-200">
            <CardContent className="pt-6">
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-lg bg-orange-100">
                <TrendingUp className="h-6 w-6 text-orange-600" />
              </div>
              <h3 className="mb-2 text-xl font-semibold text-slate-900">
                Adaptive Learning
              </h3>
              <p className="text-slate-600">
                AI continuously assesses your progress and adjusts difficulty,
                ensuring you're always challenged but never overwhelmed.
              </p>
            </CardContent>
          </Card>
        </div>
      </section>

      {/* Speaking Styles Section */}
      <section className="container mx-auto px-4 py-16">
        <h2 className="mb-12 text-center text-3xl font-bold text-slate-900">
          Learn How Real People Speak
        </h2>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[
            {
              style: "Formal Business",
              description: "Professional meetings and official contexts",
            },
            { style: "Casual Friends", description: "Everyday conversations" },
            { style: "Auntie/Uncle", description: "Warm, familiar local speech" },
            { style: "Teen Slang", description: "How young people really talk" },
            {
              style: "Academic",
              description: "University and educational settings",
            },
            { style: "Market Talk", description: "Shopping and bargaining" },
          ].map((item) => (
            <Card key={item.style} className="border-slate-200 bg-white">
              <CardContent className="pt-6">
                <h3 className="mb-2 font-semibold text-slate-900">
                  {item.style}
                </h3>
                <p className="text-sm text-slate-600">{item.description}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      {/* CTA Section */}
      <section className="container mx-auto px-4 py-16 text-center">
        <div className="mx-auto max-w-2xl rounded-2xl bg-gradient-to-r from-blue-600 to-blue-700 p-12 text-white">
          <h2 className="mb-4 text-3xl font-bold">
            Ready to Sound Like a Local?
          </h2>
          <p className="mb-8 text-blue-100">
            Join thousands learning authentic Mandarin with Dao's AI-powered
            platform.
          </p>
          <Link href="/auth/sign-up">
            <Button size="lg" variant="secondary">
              Start Free Today
            </Button>
          </Link>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t bg-white">
        <div className="container mx-auto px-4 py-8 text-center text-sm text-slate-600">
          <p>© 2025 Dao - 华语指导. Master Mandarin, the authentic way.</p>
        </div>
      </footer>
    </div>
  );
}
