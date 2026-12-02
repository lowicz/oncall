import { ReactNode } from 'react'
import { useBranding, useDocumentTitle } from '../hooks/useBranding'
import { useLanguage, useMessages } from '../i18n'
import { Mark } from '../ui'
import { docsHref } from '../lib/nav'
import { LanguageSegmented } from './LanguageControl'

/** The frame around the screens shown before a session exists: the mark, a
 *  headline, a card, and the small print with the documentation link and the
 *  language, the one preference a visitor can set before signing in.
 *  `backdrop` is drawn behind all of it and is decoration only. */
export function AuthFrame({ title, children, screen, backdrop }: {
  title: ReactNode
  children: ReactNode
  screen: string
  backdrop?: ReactNode
}) {
  const branding = useBranding()
  const t = useMessages()
  const [language] = useLanguage()
  useDocumentTitle(screen, branding.name)
  return (
    <div className="login">
      {backdrop}
      <div className="login-box">
        <Mark size={40} />
        <div>
          <h1 className="login-title">{title}</h1>
          <p className="login-sub">
            {branding.name}
            {branding.subtitle && <> · {branding.subtitle}</>}
          </p>
        </div>
        {children}
        <div className="login-foot">
          <a href={docsHref(language)}>{t.shell.documentation}</a>
          <LanguageSegmented />
        </div>
      </div>
    </div>
  )
}
