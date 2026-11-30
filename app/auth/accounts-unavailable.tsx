import Link from "next/link";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { accountsUnavailableMessage, type AuthSurface } from "./auth-error";

/**
 * The auth pages, when there is no account system to talk to.
 *
 * A self-hosted Dao, a fresh clone and an offline build have no Supabase
 * project. That must not produce a form that fails on submit: the same page
 * that exists to carry progress between devices says, plainly, that this
 * deployment keeps progress on the device and that everything else works.
 *
 * A configured project that cannot be reached is the sibling case: the form
 * would otherwise fail with the transport's own words ("Load failed"). It
 * renders this same panel, with the condition named and the promise restated.
 */
export function AccountsUnavailable({
  title,
  reason = "unconfigured",
  surface = "sign-up",
}: {
  title: string;
  reason?: "unconfigured" | "unreachable";
  surface?: AuthSurface;
}) {
  const unreachable = reason === "unreachable";

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <div className="mb-2 text-4xl font-bold text-seal">道</div>
          <p className="text-text-muted">An account is optional here</p>
        </div>
        <Card>
          <CardHeader>
            <CardTitle className="text-2xl">{title}</CardTitle>
            <CardDescription>
              {unreachable
                ? "Accounts are temporarily unavailable"
                : "Accounts aren't set up in this deployment"}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-sm leading-relaxed text-text-muted">
            {unreachable ? (
              <p>{accountsUnavailableMessage(surface)}</p>
            ) : (
              <>
                <p>
                  Every lesson, drill, dialogue and reading works without an
                  account. Your progress is saved on this device.
                </p>
                <p>
                  An account exists to carry that progress to your other devices.
                  It never unlocks material.
                </p>
              </>
            )}
            <div className="flex flex-wrap gap-2 pt-1">
              <Link href="/today">
                <Button size="sm">Continue learning</Button>
              </Link>
              <Link href="/progress">
                <Button size="sm" variant="outline">
                  See this device&apos;s progress
                </Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
