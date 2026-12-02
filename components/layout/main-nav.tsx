"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  LayoutDashboard,
  Sun,
  Menu,
  BookOpen,
  MessageCircle,
  Library,
  BookMarked,
  BarChart3,
  Settings,
  User,
  LogOut,
  UserCircle,
  Trophy,
  Sparkles,
  AudioLines,
  Dumbbell,
  GraduationCap,
  RefreshCw,
  Users,
  BookType,
  PenLine,
  BookOpenCheck,
  Radio,
  Gauge,
  Network,
  Ellipsis,
  HardDrive,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseConfigured } from "@/lib/supabase/configured";
import { hasSessionCookie } from "@/lib/supabase/session-cookie";
import { useLanguage } from "@/lib/i18n/language-context";
import { LanguageSelector } from "@/components/i18n/LanguageSelector";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { TextWithPinyinUnderneath } from "@/components/i18n/TextWithPinyin";

const navigationItems = [
  {
    key: "nav.today",
    href: "/today",
    icon: Sun,
  },
  {
    key: "nav.curriculum",
    href: "/hsk",
    icon: GraduationCap,
  },
  {
    key: "nav.review",
    href: "/review",
    icon: RefreshCw,
  },
  {
    key: "nav.tutors",
    href: "/tutors",
    icon: Users,
  },
  {
    key: "nav.learn",
    href: "/learn",
    icon: BookOpen,
  },
  {
    key: "nav.characters",
    href: "/characters",
    icon: BookType,
  },
  {
    key: "nav.read",
    href: "/read",
    icon: BookOpenCheck,
  },
  {
    key: "nav.write",
    href: "/write",
    icon: PenLine,
  },
  {
    key: "nav.immerse",
    href: "/immerse",
    icon: Radio,
  },
  {
    key: "nav.atlas",
    href: "/atlas",
    icon: Network,
  },
  {
    key: "nav.shapes",
    href: "/shapes",
    icon: Gauge,
  },
  {
    key: "nav.converse",
    href: "/conversation",
    icon: MessageCircle,
  },
  {
    key: "nav.drills",
    href: "/drills",
    icon: Dumbbell,
  },
  {
    key: "nav.pronounce",
    href: "/pronounce",
    icon: AudioLines,
  },
  {
    key: "nav.vocabulary",
    href: "/vocabulary",
    icon: Library,
  },
  {
    key: "nav.grammar",
    href: "/grammar",
    icon: BookMarked,
  },
  {
    key: "nav.progress",
    href: "/progress",
    icon: BarChart3,
  },
];

/**
 * Seventeen destinations do not fit on one row: the full set measures about
 * 1,835px before the logo and account controls, so even a 1,920px window
 * overflows. The bar therefore carries the destinations a learner reaches for
 * every day, and the rest live in a grouped "More" menu. Nothing is dropped —
 * every destination is reachable from the wide bar, from "More", and from the
 * compact menu.
 */
const PRIMARY_KEYS = [
  "nav.today",
  "nav.curriculum",
  "nav.review",
  "nav.read",
  "nav.write",
  "nav.progress",
];

const MORE_GROUPS: ReadonlyArray<{ label: string; keys: string[] }> = [
  {
    label: "Learn",
    keys: ["nav.learn", "nav.characters", "nav.vocabulary", "nav.grammar"],
  },
  {
    label: "Practice",
    keys: ["nav.drills", "nav.pronounce", "nav.converse"],
  },
  {
    label: "Explore",
    keys: ["nav.tutors", "nav.immerse", "nav.atlas", "nav.shapes"],
  },
];

const NAV_BY_KEY = new Map(navigationItems.map((item) => [item.key, item]));
const PRIMARY_ITEMS = PRIMARY_KEYS.map((key) => NAV_BY_KEY.get(key)).filter(
  (item): item is (typeof navigationItems)[number] => Boolean(item),
);

export function MainNav() {
  const pathname = usePathname();
  const router = useRouter();
  const { t, tWithPinyin, language } = useLanguage();
  const [user, setUser] = useState<any>(null);
  const [userProfile, setUserProfile] = useState<any>(null);
  // Accounts are optional. `configured` is answered from the public variables
  // alone, so the navigation knows whether a sign-in link would lead anywhere
  // without downloading the account client.
  const [configured] = useState(() => supabaseConfigured());
  const [supabase, setSupabase] = useState<SupabaseClient | null>(null);
  const [loading, setLoading] = useState(configured);

  // Whether the wide row fits is measured, not guessed: the bar renders a
  // hidden copy of the row at its natural width and compares that with the
  // space the row actually has. Adding a destination, translating a label or
  // widening the account controls moves the breakpoint on its own.
  const [wide, setWide] = useState(false);
  const slotRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const compactRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const slot = slotRef.current;
    const ghost = measureRef.current;
    if (!slot || !ghost) return;

    let frame = 0;
    const check = () => {
      const required = Math.ceil(ghost.getBoundingClientRect().width);
      setWide((current) => {
        // While compact, the trigger occupies space the bar would get back.
        // Count it, or the row could look too wide to fit only because the
        // button that would disappear is sitting in the way.
        const reclaimed = current ? 0 : (compactRef.current?.offsetWidth ?? 0);
        const available = slot.clientWidth + reclaimed;
        // One pixel of slack so a sub-pixel measurement cannot clip a label.
        return required > 0 && required + 1 <= available;
      });
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(check);
    };

    check();
    const resize = new ResizeObserver(schedule);
    resize.observe(slot);
    resize.observe(ghost);
    const mutations = new MutationObserver(schedule);
    mutations.observe(ghost, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
    });
    void document.fonts?.ready.then(schedule);

    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      mutations.disconnect();
    };
  }, [language, loading]);

  /**
   * The account client is the largest dependency in the product and the
   * navigation bar is on every page — including the lessons an anonymous
   * learner reads. It is fetched only when a session cookie says there is a
   * session to read back, so the signed-out majority never downloads it.
   * Signing in sets that cookie and a full navigation re-runs this effect.
   */
  useEffect(() => {
    if (!configured) {
      setLoading(false);
      return;
    }
    // A learner with no session cookie has nothing to read back, and the
    // account library is the largest dependency in the product: do not fetch it
    // to discover that nobody is signed in.
    if (!hasSessionCookie()) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    import("@/lib/supabase/client")
      .then(({ createOptionalClient }) => {
        if (cancelled) return;
        const client = createOptionalClient();
        setSupabase(client);
        if (!client) setLoading(false);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        console.error(
          "[nav] Could not load the account client; continuing signed out.",
          error instanceof Error ? error.message : error,
        );
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [configured]);

  useEffect(() => {
    // No account system, or no session cookie was found: nobody can be signed
    // in, so settle immediately rather than leaving an avatar skeleton on
    // screen forever.
    if (!supabase) return;

    loadUser();

    // Listen for auth changes
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user) {
        setUser(session.user);
        loadUserProfile(session.user.id);
      } else {
        setUser(null);
        setUserProfile(null);
      }
    });

    return () => {
      subscription.unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supabase]);

  async function loadUser() {
    if (!supabase) {
      setLoading(false);
      return;
    }

    try {
      const { data: { user: currentUser } } = await supabase.auth.getUser();
      if (currentUser) {
        setUser(currentUser);
        await loadUserProfile(currentUser.id);
      }
    } catch (error) {
      console.error('Error loading user:', error);
    } finally {
      setLoading(false);
    }
  }

  async function loadUserProfile(userId: string) {
    if (!supabase) return;

    try {
      const { data: profile } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .single();
      
      if (profile) {
        setUserProfile(profile);
      }
    } catch (error) {
      console.error('Error loading profile:', error);
    }
  }

  async function handleLogout() {
    if (!supabase) return;

    try {
      await supabase.auth.signOut();
      router.push('/');
      router.refresh();
    } catch (error) {
      console.error('Error logging out:', error);
    }
  }

  const userInitials = user?.email
    ? user.email.substring(0, 2).toUpperCase()
    : 'U';

  const displayName = userProfile?.full_name || user?.email?.split('@')[0] || 'User';

  const navLabel = (key: string) => {
    const label = t(key);
    return language === "zh-pinyin" ? (
      <TextWithPinyinUnderneath>{label}</TextWithPinyinUnderneath>
    ) : (
      label
    );
  };

  const desktopLink = (item: (typeof navigationItems)[number]) => {
    const isActive =
      pathname === item.href || pathname?.startsWith(item.href + "/");
    return (
      <Link key={item.href} href={item.href} className="shrink-0">
        <div
          className={cn(
            "flex items-center gap-2 whitespace-nowrap rounded-chip px-2.5 py-2",
            isActive
              ? "bg-surface text-brand"
              : "text-text-muted hover:bg-surface hover:text-text"
          )}
        >
          <item.icon className="h-4 w-4 shrink-0" />
          <span className="font-medium">{navLabel(item.key)}</span>
        </div>
      </Link>
    );
  };

  // The same tree is painted when it fits and measured when it does not, so
  // the breakpoint can never disagree with the content.
  const desktopRow = (
    <div className="flex items-center gap-1 whitespace-nowrap">
      {PRIMARY_ITEMS.map(desktopLink)}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="sm"
            className="gap-1 px-2.5 font-medium"
            aria-label="More destinations"
          >
            <Ellipsis className="h-4 w-4 shrink-0" />
            <span>More</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          {MORE_GROUPS.map((group, index) => (
            <div key={group.label}>
              {index > 0 ? <DropdownMenuSeparator /> : null}
              <DropdownMenuLabel className="text-xs font-medium text-text-muted">
                {group.label}
              </DropdownMenuLabel>
              {group.keys.map((key) => {
                const item = NAV_BY_KEY.get(key);
                if (!item) return null;
                return (
                  <Link key={item.href} href={item.href}>
                    <DropdownMenuItem className="cursor-pointer">
                      <item.icon className="mr-2 h-4 w-4" />
                      <span>{navLabel(item.key)}</span>
                    </DropdownMenuItem>
                  </Link>
                );
              })}
            </div>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );

  return (
    <nav className="sticky top-0 z-50 w-full border-b border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80">
      <div className="container mx-auto flex h-16 items-center justify-between px-4">
        {/* Logo */}
        <Link href="/" className="flex shrink-0 items-center space-x-2">
          <div className="flex items-center space-x-2">
            {/* The 道 mark is the seal: paper tile, carved red glyph. Same
                treatment as the landing nav, and the only seal in the chrome. */}
            <div className="flex h-10 w-10 items-center justify-center rounded-chip border border-border bg-surface">
              <span className="text-xl font-bold leading-none text-seal">道</span>
            </div>
            <div className="hidden sm:block">
              <div className="text-lg font-bold text-text">
                Dao
              </div>
              <div lang="zh-CN" className="text-xs text-text-muted">华语指导</div>
            </div>
          </div>
        </Link>

        {/* Navigation Items */}
        <div
          ref={slotRef}
          className="relative flex min-w-0 flex-1 items-center justify-center overflow-hidden px-2"
        >
          {/*
            Invisible at natural width: this is the measurement the breakpoint
            is derived from. `invisible` keeps it out of paints and focus order;
            it stays in layout so its intrinsic width is real.
          */}
          <div
            ref={measureRef}
            aria-hidden="true"
            className="pointer-events-none invisible absolute left-0 top-1/2 flex -translate-y-1/2 items-center gap-1 whitespace-nowrap"
          >
            {desktopRow}
          </div>

          {wide ? <div className="flex items-center">{desktopRow}</div> : null}
        </div>

        {/* User Profile & Menu */}
        <div className="flex shrink-0 items-center space-x-2 sm:space-x-4">
          {/* Compact navigation for widths where the full bar does not fit. */}
          {wide ? null : (
            <div ref={compactRef}>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon" aria-label="Open navigation">
                    <Menu className="h-5 w-5" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-72">
                  {navigationItems.map((item) => (
                    <Link key={item.href} href={item.href}>
                      <DropdownMenuItem className="cursor-pointer">
                        <item.icon className="mr-2 h-4 w-4" />
                        <span>{navLabel(item.key)}</span>
                      </DropdownMenuItem>
                    </Link>
                  ))}
                  <DropdownMenuSeparator />
                  <div className="px-2 py-2">
                    <p className="mb-2 text-xs font-medium text-text-muted">
                      Theme
                    </p>
                    <ThemeToggle variant="panel" />
                  </div>
                  {configured ? null : (
                    <>
                      <DropdownMenuSeparator />
                      <p className="px-3 py-2 text-xs leading-relaxed text-text-muted">
                        Progress is saved on this device. An account only
                        carries it to other devices.
                      </p>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          )}

          {/* Appearance */}
          <div className="hidden items-center sm:flex">
            <ThemeToggle />
          </div>

          {/* Language Selector */}
          <LanguageSelector />
          
          {loading ? (
            <div className="h-10 w-10 rounded-full bg-surface" />
          ) : user ? (
            <>
              {/* Features Link */}
              <Button
                asChild
                variant="ghost"
                size="sm"
                className="hidden sm:flex items-center gap-2"
              >
                <Link href="/features">
                  <Sparkles className="h-4 w-4" />
                  <span className="hidden lg:inline">
                    {language === 'zh-pinyin' ? (
                      <TextWithPinyinUnderneath>{t('nav.features')}</TextWithPinyinUnderneath>
                    ) : (
                      t('nav.features')
                    )}
                  </span>
                </Link>
              </Button>

              {/* User Dropdown */}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" className="relative h-10 w-10 rounded-full hover:ring-2 hover:ring-focus-ring transition-colors">
                    <Avatar className="h-10 w-10 border border-brand">
                      <AvatarFallback className="bg-brand text-brand-contrast font-semibold">
                        {userInitials}
                      </AvatarFallback>
                    </Avatar>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent className="w-64" align="end">
                  <DropdownMenuLabel className="font-normal">
                    <div className="flex flex-col space-y-1">
                      <p className="text-sm font-medium leading-none">{displayName}</p>
                      <p className="text-xs leading-none text-text-muted">
                        {user.email}
                      </p>
                    </div>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <Link href="/dashboard">
                    <DropdownMenuItem className="cursor-pointer">
                      <LayoutDashboard className="mr-2 h-4 w-4" />
                      <span>
                        {language === 'zh-pinyin' ? (
                          <TextWithPinyinUnderneath>{t('user.dashboard')}</TextWithPinyinUnderneath>
                        ) : (
                          t('user.dashboard')
                        )}
                      </span>
                    </DropdownMenuItem>
                  </Link>
                  <Link href="/features">
                    <DropdownMenuItem className="cursor-pointer">
                      <Sparkles className="mr-2 h-4 w-4" />
                      <span>
                        {language === 'zh-pinyin' ? (
                          <TextWithPinyinUnderneath>{t('user.features')}</TextWithPinyinUnderneath>
                        ) : (
                          t('user.features')
                        )}
                      </span>
                    </DropdownMenuItem>
                  </Link>
                  <Link href="/progress">
                    <DropdownMenuItem className="cursor-pointer">
                      <Trophy className="mr-2 h-4 w-4" />
                      <span>
                        {language === 'zh-pinyin' ? (
                          <TextWithPinyinUnderneath>{t('user.progress')}</TextWithPinyinUnderneath>
                        ) : (
                          t('user.progress')
                        )}
                      </span>
                    </DropdownMenuItem>
                  </Link>
                  <DropdownMenuSeparator />
                  <Link href="/settings">
                    <DropdownMenuItem className="cursor-pointer">
                      <Settings className="mr-2 h-4 w-4" />
                      <span>
                        {language === 'zh-pinyin' ? (
                          <TextWithPinyinUnderneath>{t('user.settings')}</TextWithPinyinUnderneath>
                        ) : (
                          t('user.settings')
                        )}
                      </span>
                    </DropdownMenuItem>
                  </Link>
                  <Link href="/profile">
                    <DropdownMenuItem className="cursor-pointer">
                      <UserCircle className="mr-2 h-4 w-4" />
                      <span>
                        {language === 'zh-pinyin' ? (
                          <TextWithPinyinUnderneath>{t('user.profile')}</TextWithPinyinUnderneath>
                        ) : (
                          t('user.profile')
                        )}
                      </span>
                    </DropdownMenuItem>
                  </Link>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem 
                    className="cursor-pointer text-danger"
                    onClick={handleLogout}
                  >
                    <LogOut className="mr-2 h-4 w-4" />
                    <span>
                      {language === 'zh-pinyin' ? (
                        <TextWithPinyinUnderneath>{t('user.logout')}</TextWithPinyinUnderneath>
                      ) : (
                        t('user.logout')
                      )}
                    </span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          ) : configured ? (
            <div className="flex items-center space-x-2">
              {/*
                `asChild` makes the Button *be* the link. Wrapping a <Button> in
                a <Link> nests a <button> inside an <a>: invalid HTML, and two
                tab stops for one destination, so a keyboard learner pressed Tab
                twice for every sign-in link.
              */}
              <Button asChild variant="ghost" size="sm">
                <Link href="/auth/login">
                  {language === 'zh-pinyin' ? (
                    <TextWithPinyinUnderneath>{t('nav.login')}</TextWithPinyinUnderneath>
                  ) : (
                    t('nav.login')
                  )}
                </Link>
              </Button>
              <Button asChild size="sm">
                <Link href="/auth/sign-up">
                  {language === 'zh-pinyin' ? (
                    <TextWithPinyinUnderneath>{t('nav.signUp')}</TextWithPinyinUnderneath>
                  ) : (
                    t('nav.signUp')
                  )}
                </Link>
              </Button>
            </div>
          ) : (
            /*
              No account system is installed. That is the anonymous state, not a
              broken one: every lesson and drill is usable, progress is in this
              browser, and an account would only carry it to another device.
              A sign-in link here would be a dead end, so the account slot says
              where progress lives instead.
            */
            <Button asChild variant="ghost" size="sm" className="gap-1.5">
              <Link
                href="/progress"
                title="Progress is saved on this device. An account only carries it to other devices."
                aria-label="Progress is saved on this device. An account only carries it to other devices."
              >
                <HardDrive className="h-4 w-4" />
                <span className="hidden lg:inline">On this device</span>
              </Link>
            </Button>
          )}
        </div>
      </div>
    </nav>
  );
}

