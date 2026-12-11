"""Configuração lida do .env (pydantic-settings). Sem nenhuma chave, tudo roda offline com o seed."""

import json
from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT_DIR = Path(__file__).resolve().parent.parent.parent


class Settings(BaseSettings):
    # env vazia = padrão daqui: o docker-compose repassa toda variável, mesmo sem valor (ex.: LLM_THINKING)
    model_config = SettingsConfigDict(env_file=ROOT_DIR / ".env", extra="ignore", env_ignore_empty=True)

    # LLM: none = heurística determinística (padrão, reprodutível)
    llm_provider: Literal["none", "anthropic", "openai", "openrouter"] = "none"
    llm_model: str = "claude-opus-5-5"
    llm_api_key: str = Field(default="", repr=False)
    llm_base_url: str = ""          # provider=openai (qualquer API compatível); openrouter já tem padrão
    llm_timeout_seconds: float = 60
    llm_max_tokens: int = Field(default=800, ge=64)   # teto da resposta: resposta degenerada não segura a chamada até o timeout
    llm_thinking: bool | None = None   # modelos com raciocínio alternável (Qwen3, GLM...): false desliga e acelera

    # Fallback: lista JSON de endpoints tentados na ordem se o principal falhar (cota, 401/429, queda). Ex.:
    # [{"provider":"openrouter","model":"qwen/qwen3-32b,meta-llama/llama-3.3-70b-instruct","api_key":"sk-or-..."}]
    llm_fallbacks: str = Field(default="", repr=False)
    llm_cooldown_seconds: float = 60   # endpoint/chave que falhou por credencial ou cota fica de molho esse tempo

    # Agente selecionador
    agente_max_tentativas: int = 4

    # Pesquisa de preço
    busca_provider: Literal["seed", "serper"] = "seed"   # serper = Google Shopping via serper.dev (preço real)
    serper_api_key: str = Field(default="", repr=False)
    serper_limite_diario: int = 50
    preaquecer_catalogo_startup: bool = False
    preco_cache_dias: int = 7
    lojas: str = "Kabum,Pichau,Terabyte,Mercado Livre,Amazon"

    # Revisão
    bloqueante_bloqueia_exportacao: bool = True
    margem_fonte: float = 1.3       # potência da fonte >= consumo estimado x margem

    # Supabase (opcional: espelha builds, achados e histórico de preço)
    supabase_url: str = ""
    supabase_key: str = Field(default="", repr=False)

    # Langfuse (opcional)
    langfuse_public_key: str = ""
    langfuse_secret_key: str = Field(default="", repr=False)
    langfuse_base_url: str = "https://cloud.langfuse.com"

    # PostHog (opcional: eventos de produto e erros; região EU)
    posthog_api_key: str = ""
    posthog_host: str = "https://eu.i.posthog.com"

    cors_origins: str = "http://localhost:3000,http://localhost:3010"

    @property
    def serper_chaves(self) -> list[str]:
        """SERPER_API_KEY aceita várias chaves separadas por vírgula."""
        return [k.strip() for k in self.serper_api_key.split(",") if k.strip()]

    @property
    def fallbacks_llm(self) -> list[dict]:
        return json.loads(self.llm_fallbacks) if self.llm_fallbacks.strip() else []

    @property
    def preco_real(self) -> bool:
        """serper sem chave cai no seed: o .env vazio continua rodando offline."""
        return self.busca_provider == "serper" and bool(self.serper_chaves)


@lru_cache
def get_settings() -> Settings:
    return Settings()
