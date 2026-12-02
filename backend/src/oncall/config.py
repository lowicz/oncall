import os
import re
from datetime import date
from functools import lru_cache
from math import ceil
from pathlib import Path
from typing import Annotated, Self

from cryptography.fernet import Fernet
from pydantic import Field, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

from oncall.accent import WINTER_SEASON, AccentPack

CGROUP_ROOT = Path("/sys/fs/cgroup")

#: What a build from a checkout calls itself; only a release image knows better.
DEV_VERSION = "dev"


def _read_int(path: Path) -> int | None:
    try:
        return int(path.read_text().strip())
    except OSError, ValueError:
        return None


def available_cpu_count(cgroup_root: Path = CGROUP_ROOT) -> int:
    """Return the CPU allocation visible through cgroups or affinity.

    Docker's CPU quota is not reflected by ``os.cpu_count()``. Prefer the v2
    quota, then the v1 quota, and use the process affinity when neither cgroup
    exposes a finite limit. CP-SAT is deliberately capped at eight workers.
    """
    try:
        quota_text, period_text = (cgroup_root / "cpu.max").read_text().split()[:2]
        if quota_text != "max":
            quota, period = int(quota_text), int(period_text)
            if quota > 0 and period > 0:
                return max(1, min(8, ceil(quota / period)))
    except OSError, ValueError:
        pass

    quota = _read_int(cgroup_root / "cpu" / "cpu.cfs_quota_us")
    period = _read_int(cgroup_root / "cpu" / "cpu.cfs_period_us")
    if quota is not None and period is not None and quota > 0 and period > 0:
        return max(1, min(8, ceil(quota / period)))

    try:
        detected = os.process_cpu_count()
    except OSError:
        detected = os.cpu_count()
    return max(1, min(8, detected or 1))


def _web_address(value: str | None, variable: str) -> str | None:
    """Blank is unset; anything else must be an http(s) address."""
    url = (value or "").strip()
    if not url:
        return None
    if not url.lower().startswith(("https://", "http://")):
        raise ValueError(f"{variable} must start with https:// or http://")
    return url


class Settings(BaseSettings):
    #: A refused setting names the variable and the rule but never echoes the
    #: input: that is every ONCALL_* value, passwords included, and it would
    #: land in the container log.
    model_config = SettingsConfigDict(
        env_file=".env", env_prefix="ONCALL_", extra="ignore", hide_input_in_errors=True
    )

    #: Product name shown in the interface, e-mails and calendar names. The
    #: subtitle is the optional second line under the name in the rail and on
    #: the login screen; empty hides it. Both are deployment settings so the
    #: public repository carries no organisation name.
    app_name: str = "On-call"
    app_subtitle: str = ""
    #: Opt-in decoration of the interface (`oncall.accent`): the packs this
    #: deployment allows, comma-separated. Empty, the default, draws nothing.
    #: It is written once and left, because each pack knows its own days:
    #: `winter` holds through its season, 6 December to 6 January unless both
    #: bounds below name another (MM-DD, inclusive, across New Year when the
    #: first is the later date); `doodles` puts a small drawing on the logo
    #: mark on seven days of the year and ignores the bounds.
    accent: Annotated[tuple[AccentPack, ...], NoDecode] = ()
    accent_from: str = ""
    accent_until: str = ""
    #: The release this process runs, shown in the interface. The image bakes
    #: in the git tag it was built from (backend/Dockerfile, ARG ONCALL_VERSION
    #: from release.yml), so this names what really runs even when the host's
    #: ONCALL_VERSION in .env is a floating tag such as `1.2`; Compose passes
    #: no ONCALL_VERSION to the containers on purpose. A checkout build has no
    #: tag and says `dev`.
    version: str = DEV_VERSION
    database_url: str = "postgresql+asyncpg://oncall:oncall@localhost:5432/oncall"
    database_pool_size: int = Field(default=3, ge=1, le=20)
    database_max_overflow: int = Field(default=2, ge=0, le=20)
    effective_assignments_cache_seconds: float = Field(default=1.0, ge=0, le=5)
    session_cookie_name: str = "oncall_session"
    session_cookie_secure: bool = False
    session_ttl_hours: int = 12
    #: The application is served same-origin behind nginx, so the browser never
    #: makes a cross-origin API call in production and the allow-list is only
    #: the deployment's own origin. A developer running the Vite server directly
    #: (not through its `/api` proxy) adds `http://localhost:5173`.
    cors_origins: list[str] = ["http://localhost:8080"]
    #: Networks whose `X-Real-IP` is trusted for the per-IP login throttle and
    #: the security log. The shipped nginx reaches the API over a private
    #: container network and overwrites `X-Real-IP` with the real peer
    #: (`$remote_addr`), so the loopback and private ranges are trusted by
    #: default and a remote client cannot forge its throttle bucket even if the
    #: API port is published by mistake. Tighten this to the proxy's own address
    #: when the API is deliberately exposed without nginx in front.
    trusted_proxies: list[str] = [
        "127.0.0.0/8",
        "::1/128",
        "10.0.0.0/8",
        "172.16.0.0/12",
        "192.168.0.0/16",
        "fc00::/7",
    ]

    #: PEM bundle of the CAs this deployment trusts beyond the image's public
    #: roots (`oncall.trust`): SMTP and Orange WCO add it to those roots, the
    #: directory trusts it alone. Unset, the public roots decide; certificate
    #: verification is never turned off.
    ca_file: str | None = None

    # Optional Active Directory / LDAP authentication. Local accounts remain
    # available regardless of this switch or the directory's availability.
    ldap_enabled: bool = False
    ldap_server_uri: str | None = None
    ldap_bind_dn: str | None = None
    ldap_bind_password: str | None = None
    ldap_base_dn: str | None = None
    ldap_user_filter: str | None = None
    ldap_start_tls: bool = True
    ldap_connect_timeout_seconds: float = Field(default=5.0, gt=0, le=60)
    ldap_attribute_personnel_number: str = "employeeNumber"
    ldap_attribute_first_name: str = "givenName"
    ldap_attribute_last_name: str = "sn"
    ldap_attribute_email: str = "mail"
    #: The person's phone number (`mobile` in Active Directory), read at
    #: sign-in to fill an account that has none; a number typed by hand is
    #: never replaced. Empty, the default, reads no number.
    ldap_attribute_phone: str = ""
    #: The person's photo, shown as their avatar in the interface. Active
    #: Directory keeps a small JPEG in `thumbnailPhoto` (what Outlook and
    #: Teams show); an inetOrgPerson directory keeps one in `jpegPhoto`. Read
    #: on demand for the signed-in person only and never stored; empty turns
    #: the photo off, so the service account then needs no right to read it.
    ldap_attribute_photo: str = "thumbnailPhoto"

    # Optional single sign-on through an OpenID Connect provider (Keycloak):
    # a second door beside the password and the directory, which keep
    # working whatever its state. The ID token's personnel number claim
    # names the account, the column a directory sign-in binds on; nothing
    # is provisioned, converted or synchronised. The redirect URI to
    # register at the provider is `public_base_url` + the callback path
    # (`oncall.sso_auth`).
    sso_enabled: bool = False
    #: `https://keycloak.example/realms/firma`: where discovery is read and
    #: what the ID token's `iss` must equal.
    sso_issuer: str | None = None
    #: The public client at the provider; PKCE, no client secret.
    sso_client_id: str | None = None
    sso_claim_personnel_number: str = "employeeNumber"
    #: Connect and read timeout of every call to the provider, so a hung
    #: provider cannot hold an API worker longer than that.
    sso_timeout_seconds: float = Field(default=5.0, gt=0, le=60)

    # External SMTP service. Not hosted by this project; when smtp_host is
    # unset, e-mail notifications are marked as skipped instead of sent.
    smtp_host: str | None = None
    smtp_port: int = 587
    #: Both set, the application logs in (SMTP AUTH) before it sends; both
    #: unset, it sends without logging in, to a relay that decides by the
    #: client's EHLO name or address whether it may. One without the other
    #: is refused at startup.
    smtp_username: str | None = None
    smtp_password: str | None = None
    # FQDN sent in EHLO/HELO; some SMTP servers require a specific client name.
    smtp_local_hostname: str | None = None
    #: TLS from the first byte (usually port 465) or a STARTTLS upgrade of a
    #: plain connection (587); both off is a plain connection (25). Both on
    #: is refused at startup.
    smtp_use_tls: bool = False
    smtp_starttls: bool = True
    email_from: str = "On-call <oncall@example.com>"

    #: Fernet keys that encrypt the secrets the database keeps (`oncall.secrets`),
    #: comma-separated: the first encrypts, every one decrypts, so a new key is
    #: put first and the old one dropped once nothing is encrypted under it.
    #: Unset, nothing can be stored encrypted and whatever needs it stays off.
    secrets_key: SecretStr | None = None

    public_base_url: str = "http://localhost:8080"

    worker_poll_seconds: float = 5.0
    worker_batch_size: int = 20
    #: How often an idle generation lane checks for a queued run. Kept short so
    #: a freshly queued generation starts promptly; a lane that just finished a
    #: run re-checks with no delay.
    generation_poll_seconds: float = 1.0
    #: Generation lanes running in parallel in the worker. Default 1 is
    #: deliberate: with two CPUs allocated, two solvers running side by side are
    #: slower than the same two run back to back. Raise it only when the
    #: worker has cores to spare.
    generation_concurrency: int = Field(default=1, ge=1, le=4)
    #: How long a run may sit in `running` without its progress loop touching
    #: the row before another worker declares it abandoned. The loop touches
    #: the row once per second, so this is a margin for a stalled event loop or
    #: a slow database, not a bound on the solve: a healthy generation keeps
    #: beating however long it takes.
    stale_run_seconds: float = Field(default=120.0, ge=10, le=3600)
    #: CP-SAT threads per solve. Unset or empty, the solver takes
    #: `available_cpu_count()`.
    solver_workers: int | None = Field(default=None, ge=1, le=8)
    solver_log: bool = False
    notification_max_attempts: int = 5
    #: How long a worker's claim on an outbox row holds before the row becomes
    #: eligible again. Must comfortably exceed one provider call: it is what
    #: keeps a second worker off a message that is mid-flight, and what gets
    #: the message delivered anyway if the worker holding it dies.
    notification_lease_seconds: float = Field(default=300.0, ge=30, le=3600)
    handover_reminder_hour: int = 9  # Europe/Warsaw local time
    #: When coordinators and admins are told who is on duty today. Its own
    #: hour, Europe/Warsaw local time like the one above and independent of it.
    coordinator_digest_hour: int = Field(default=8, ge=0, le=23)
    #: The page the team switches the on-call number on. The notice on the
    #: first day of a PRIMARY segment links to it; unset or empty, that notice
    #: asks for the switch without a link. The page is outside this application,
    #: so there is no default. Read from `ONCALL_SWITCH_URL`: the alias keeps
    #: the prefix from being written twice.
    oncall_switch_url: str | None = Field(default=None, validation_alias="oncall_switch_url")
    #: How often the worker reports how much work is waiting. The sample is one
    #: indexed read per queue and it is emitted whether or not anything is
    #: happening: a heartbeat that stops is the cheapest sign that the worker
    #: has, and a minute of silence is the most an operator has to wait to see
    #: it.
    metrics_interval_seconds: float = Field(default=60.0, ge=5, le=3600)
    #: Retention: how long the worker keeps rows nobody reads any more before
    #: it deletes them, in days; 0 keeps that table for ever. Business audit
    #: events are the history an administrator reads back; sign-in records
    #: (`auth.login` and the refused attempts) are a security log and the bulk
    #: of the table; a finished outbox row is kept only for the operator to
    #: read what went out; a finished generation run is read by the
    #: coordinator who asked for it, for a day or two. Expired sessions and
    #: account links have no setting: a missing row answers exactly as an
    #: expired one. The override records a republish reads are never deleted,
    #: whatever the audit age (`oncall.retention`).
    retention_audit_days: int = Field(default=365, ge=0, le=36500)
    retention_login_audit_days: int = Field(default=90, ge=0, le=36500)
    retention_outbox_days: int = Field(default=90, ge=0, le=36500)
    retention_runs_days: int = Field(default=30, ge=0, le=36500)
    #: The worker's rhythm and the size of one deletion: a pass runs every
    #: interval, deletes the oldest expired rows in batches of this size, one
    #: short transaction each, and stops after `max_batches` per table so the
    #: first pass over a database that grew for years is bounded; what it
    #: leaves is simply older on the next pass.
    retention_interval_seconds: float = Field(default=3600.0, ge=60, le=86400)
    retention_batch_size: int = Field(default=1000, ge=100, le=10000)
    retention_max_batches: int = Field(default=20, ge=1, le=1000)

    @field_validator("version")
    @classmethod
    def _blank_version_means_dev(cls, value: str) -> str:
        """An empty ONCALL_VERSION (a copied .env with the line unset) is a dev build."""
        return value.strip() or DEV_VERSION

    @field_validator("accent", mode="before")
    @classmethod
    def _accent_is_a_comma_separated_list(cls, value: object) -> object:
        """`winter,doodles` as the environment writes it; blank is none."""
        if isinstance(value, str):
            return tuple(name.strip() for name in value.split(",")) if value.strip() else ()
        return value

    @field_validator("accent_from", "accent_until")
    @classmethod
    def _accent_bound_is_a_day_of_the_year(cls, value: str) -> str:
        """Blank is unset; anything else is a day of the year, 29 February
        included, in two digits each so two bounds compare as text."""
        if not value.strip():
            return ""
        try:
            if not re.fullmatch(r"\d{2}-\d{2}", value, re.ASCII):
                raise ValueError
            date.fromisoformat(f"2000-{value}")
        except ValueError:
            raise ValueError(
                "ONCALL_ACCENT_FROM and ONCALL_ACCENT_UNTIL are days of the year written "
                "MM-DD, such as 12-06."
            ) from None
        return value

    @field_validator("solver_workers", mode="before")
    @classmethod
    def _blank_solver_workers_is_unset(cls, value: object) -> object:
        """Blank is unset, as Compose passes an unset variable."""
        return None if isinstance(value, str) and not value.strip() else value

    @field_validator("oncall_switch_url")
    @classmethod
    def _switch_url_is_a_web_address(cls, value: str | None) -> str | None:
        """Blank is unset; anything else must be an http(s) address, since a
        reader follows it straight from the e-mail."""
        return _web_address(value, "ONCALL_SWITCH_URL")

    @field_validator("sso_issuer")
    @classmethod
    def _sso_issuer_is_a_web_address(cls, value: str | None) -> str | None:
        """Blank is unset; anything else must be an http(s) address, since the
        browser is sent there and discovery is read under it. Stored without a
        trailing slash, the form an ID token's `iss` carries."""
        url = _web_address(value, "ONCALL_SSO_ISSUER")
        return url.rstrip("/") if url else None

    @field_validator("smtp_host", "smtp_local_hostname", "ca_file", "sso_client_id")
    @classmethod
    def _blank_is_unset(cls, value: str | None) -> str | None:
        """Blank is unset, as Compose passes an unset variable: no host turns
        e-mail off, no local hostname lets the EHLO carry the system's FQDN,
        no CA file leaves the image's public roots alone, no client id is
        refused with single sign-on on."""
        return (value or "").strip() or None

    @field_validator("smtp_username", "smtp_password")
    @classmethod
    def _blank_smtp_credential_is_unset(cls, value: str | None) -> str | None:
        """Blank is unset: aiosmtplib logs in whenever a username is not None,
        which a relay without authentication refuses. Anything else is used
        exactly as written, since a password may begin or end with a space."""
        return value if value and value.strip() else None

    @field_validator("secrets_key")
    @classmethod
    def _secrets_key_is_fernet_keys(cls, value: SecretStr | None) -> SecretStr | None:
        """Blank is unset. Otherwise every comma-separated entry must be a
        Fernet key, checked at startup rather than on the first save, and
        named by its position only: the message lands in the container log."""
        raw = value.get_secret_value() if value else ""
        keys = [key.strip() for key in raw.split(",") if key.strip()]
        if not keys:
            return None
        for position, key in enumerate(keys, start=1):
            try:
                Fernet(key)
            except ValueError:
                raise ValueError(
                    f"ONCALL_SECRETS_KEY entry {position} is not a Fernet key; generate one with "
                    '`python -c "from cryptography.fernet import Fernet; '
                    'print(Fernet.generate_key().decode())"`.'
                ) from None
        return SecretStr(",".join(keys))

    @model_validator(mode="after")
    def _accent_bounds_come_in_pairs(self) -> Self:
        """Half a season has no meaning, and guessing the other half would
        decorate on days nobody chose."""
        if bool(self.accent_from) != bool(self.accent_until):
            raise ValueError(
                "Set both ONCALL_ACCENT_FROM and ONCALL_ACCENT_UNTIL to move the winter "
                "season, or leave both empty for 6 December to 6 January."
            )
        return self

    @model_validator(mode="after")
    def _smtp_credentials_come_in_pairs(self) -> Self:
        """A username alone would log in with an empty password, and a
        password alone would not log in at all: mail would go out
        unauthenticated from a deployment that meant to authenticate."""
        if (self.smtp_username is None) != (self.smtp_password is None):
            raise ValueError(
                "Set both ONCALL_SMTP_USERNAME and ONCALL_SMTP_PASSWORD to log in to the SMTP "
                "server, or leave both empty for a relay that accepts the application without "
                "logging in."
            )
        return self

    @model_validator(mode="after")
    def _smtp_tls_is_one_mode(self) -> Self:
        """aiosmtplib refuses both at once on every send; saying so at startup
        is what keeps the outbox and the backup alert from failing silently."""
        if self.smtp_use_tls and self.smtp_starttls:
            raise ValueError(
                "ONCALL_SMTP_USE_TLS and ONCALL_SMTP_STARTTLS exclude each other: TLS from the "
                "first byte (usually port 465) needs ONCALL_SMTP_STARTTLS=false."
            )
        return self

    @model_validator(mode="after")
    def _sso_needs_an_issuer_and_a_client_id(self) -> Self:
        """Single sign-on with no provider or no client to name would send
        every person to a dead door; refusing at startup says so once."""
        if self.sso_enabled and (self.sso_issuer is None or self.sso_client_id is None):
            raise ValueError(
                "ONCALL_SSO_ENABLED is true but ONCALL_SSO_ISSUER or ONCALL_SSO_CLIENT_ID is "
                "empty; set both, or turn single sign-on off."
            )
        return self

    @model_validator(mode="after")
    def _https_requires_secure_cookie(self) -> Self:
        """An https deployment must issue a `Secure` session cookie.

        Without this a TLS deployment that forgot the flag would keep serving
        the auth cookie over the pre-redirect cleartext request; failing at
        startup makes that misconfiguration impossible to run silently.
        """
        if self.public_base_url.lower().startswith("https://") and not self.session_cookie_secure:
            raise ValueError(
                "ONCALL_PUBLIC_BASE_URL is https:// but ONCALL_SESSION_COOKIE_SECURE is false; "
                "set ONCALL_SESSION_COOKIE_SECURE=true so the session cookie is never sent in "
                "cleartext."
            )
        return self

    @property
    def accent_season(self) -> tuple[str, str]:
        """The inclusive MM-DD bounds of `winter`: this deployment's own, or
        the pack's."""
        return (self.accent_from, self.accent_until) if self.accent_from else WINTER_SEASON


@lru_cache
def get_settings() -> Settings:
    return Settings()
