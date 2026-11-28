"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { useEffect, useState } from "react";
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
import { createClient } from "@/lib/supabase/client";
import { useLanguage } from "@/lib/i18n/language-context";
import { LanguageSelector } from "@/components/i18n/LanguageSelector";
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

export function MainNav() {
  const pathname = usePathname();
  const router = useRouter();
  const { t, tWithPinyin, language } = useLanguage();
  const [user, setUser] = useState<any>(null);
  const [userProfile, setUserProfile] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const supabase = createClient();

  useEffect(() => {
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
  }, []);

  async function loadUser() {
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

  return (
    <nav className="sticky top-0 z-50 w-full border-b bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/60 dark:bg-slate-900/95 dark:border-slate-800">
      <div className="container mx-auto flex h-16 items-center justify-between px-4">
        {/* Logo */}
        <Link href="/" className="flex items-center space-x-2">
          <motion.div
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            className="flex items-center space-x-2"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-gradient-to-br from-blue-500 via-cyan-500 to-teal-500 shadow-lg">
              <span className="text-xl font-bold text-white">道</span>
            </div>
            <div className="hidden sm:block">
              <div className="text-lg font-bold bg-gradient-to-r from-gray-900 to-gray-600 bg-clip-text text-transparent dark:from-gray-100 dark:to-gray-300">
                Dao
              </div>
              <div className="text-xs text-gray-500 dark:text-gray-400">华语指导</div>
            </div>
          </motion.div>
        </Link>

        {/* Navigation Items */}
        <div className="hidden xl:flex items-center space-x-1">
          {navigationItems.map((item) => {
            const isActive = pathname === item.href || pathname?.startsWith(item.href + "/");
            const label = t(item.key);
            return (
              <Link key={item.href} href={item.href}>
                <motion.div
                  whileHover={{ y: -2 }}
                  whileTap={{ y: 0 }}
                  className={cn(
                    "flex items-center space-x-2 px-2.5 py-2 rounded-lg transition-colors",
                    isActive
                      ? "bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300"
                      : "text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-slate-800 hover:text-gray-900 dark:hover:text-gray-100"
                  )}
                >
                  <item.icon className="h-4 w-4" />
                  <span className="font-medium">
                    {language === 'zh-pinyin' ? (
                      <TextWithPinyinUnderneath>{label}</TextWithPinyinUnderneath>
                    ) : (
                      label
                    )}
                  </span>
                </motion.div>
              </Link>
            );
          })}
        </div>

        {/* User Profile & Menu */}
        <div className="flex items-center space-x-2 sm:space-x-4">
          {/* Compact navigation for widths where the full bar does not fit. */}
          <div className="xl:hidden">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" aria-label="Open navigation">
                  <Menu className="h-5 w-5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                {navigationItems.map((item) => (
                  <Link key={item.href} href={item.href}>
                    <DropdownMenuItem className="cursor-pointer">
                      <item.icon className="mr-2 h-4 w-4" />
                      <span>{t(item.key)}</span>
                    </DropdownMenuItem>
                  </Link>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          {/* Language Selector */}
          <LanguageSelector />
          
          {loading ? (
            <div className="h-10 w-10 rounded-full bg-gray-200 dark:bg-slate-700 animate-pulse" />
          ) : user ? (
            <>
              {/* Features Link */}
              <Link href="/features">
                <Button variant="ghost" size="sm" className="hidden sm:flex items-center gap-2">
                  <Sparkles className="h-4 w-4" />
                  <span className="hidden lg:inline">
                    {language === 'zh-pinyin' ? (
                      <TextWithPinyinUnderneath>{t('nav.features')}</TextWithPinyinUnderneath>
                    ) : (
                      t('nav.features')
                    )}
                  </span>
                </Button>
              </Link>

              {/* User Dropdown */}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" className="relative h-10 w-10 rounded-full hover:ring-2 hover:ring-blue-500 transition-all">
                    <Avatar className="h-10 w-10 border-2 border-blue-500">
                      <AvatarFallback className="bg-gradient-to-r from-blue-500 to-purple-600 text-white font-semibold">
                        {userInitials}
                      </AvatarFallback>
                    </Avatar>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent className="w-64" align="end">
                  <DropdownMenuLabel className="font-normal">
                    <div className="flex flex-col space-y-1">
                      <p className="text-sm font-medium leading-none">{displayName}</p>
                      <p className="text-xs leading-none text-gray-500 dark:text-gray-400">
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
                    className="cursor-pointer text-red-600 dark:text-red-400 focus:text-red-600 dark:focus:text-red-400"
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
          ) : (
            <div className="flex items-center space-x-2">
              <Link href="/auth/login">
                <Button variant="ghost" size="sm">
                  {language === 'zh-pinyin' ? (
                    <TextWithPinyinUnderneath>{t('nav.login')}</TextWithPinyinUnderneath>
                  ) : (
                    t('nav.login')
                  )}
                </Button>
              </Link>
              <Link href="/auth/sign-up">
                <Button size="sm">
                  {language === 'zh-pinyin' ? (
                    <TextWithPinyinUnderneath>{t('nav.signUp')}</TextWithPinyinUnderneath>
                  ) : (
                    t('nav.signUp')
                  )}
                </Button>
              </Link>
            </div>
          )}
        </div>
      </div>
    </nav>
  );
}

