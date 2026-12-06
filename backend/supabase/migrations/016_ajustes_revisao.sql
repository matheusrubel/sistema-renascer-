-- Ajustes encontrados na revisão de código. Aplicar no SQL Editor depois da 015. É segura para repetir.
--
-- 1. Fuso horário de Brasília nas funções que usam "hoje" (current_date).
--
-- O servidor do Supabase trabalha em UTC: depois das 21h no Brasil, current_date já é o dia seguinte.
-- Sem este ajuste, um participante incluído à noite entrava na turma com a data de amanhã (e não
-- aparecia na chamada de hoje), a saída da turma e o "hoje" do relatório ficavam um dia à frente e
-- a data futura do encontro era checada contra o dia errado.
-- A configuração vale só durante a execução de cada função; nada mais no banco muda.

alter function public.salvar_turma(uuid, uuid, text, smallint[], time, time, text, date, date, text, uuid[])
  set timezone = 'America/Sao_Paulo';
alter function public.atualizar_participantes_turma(uuid, uuid[], uuid[], text)
  set timezone = 'America/Sao_Paulo';
alter function public.abrir_encontro(uuid, date)
  set timezone = 'America/Sao_Paulo';
alter function public.relatorio_turma(uuid, date, date)
  set timezone = 'America/Sao_Paulo';
alter function public.registrar_atendimento(uuid, text, timestamptz, uuid, text, text, text, jsonb)
  set timezone = 'America/Sao_Paulo';

-- Valores padrão das colunas de data (usados se alguém inserir sem informar a data).
alter table public.turmas alter column data_inicio set default ((now() at time zone 'America/Sao_Paulo')::date);
alter table public.turma_participantes alter column data_entrada set default ((now() at time zone 'America/Sao_Paulo')::date);
alter table public.encaminhamentos alter column data_encaminhamento set default ((now() at time zone 'America/Sao_Paulo')::date);

-- 2. "Outro benefício" protegido também contra alteração direta na tabela (não só pela função de salvar).
create or replace function public.proteger_outro_beneficio()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.nome = 'Outro benefício' and (new.nome is distinct from old.nome or not new.ativo) then
    raise exception 'A opção “Outro benefício” é fixa: ela permite descrever benefícios que não estão na lista.' using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists proteger_outro_beneficio on public.catalogo_beneficios;
create trigger proteger_outro_beneficio
before update on public.catalogo_beneficios
for each row execute function public.proteger_outro_beneficio();

notify pgrst, 'reload schema';
