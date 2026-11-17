-- Correção da 018: as mensagens de validação ("Informe a validade", "Informe o nome" etc.) eram
-- trocadas por uma mensagem genérica ("Origem inválida", "Verifique a unidade"...), porque o tratamento de
-- erro da função capturava também os avisos da própria função. Agora cada regra é conferida antes de gravar.
-- Aplicar no SQL Editor depois da 018. É segura para repetir.

create or replace function public.salvar_estoque_item(p_id uuid, p_nome text, p_categoria uuid, p_unidade text, p_perecivel boolean, p_minimo numeric, p_ativo boolean)
returns uuid language plpgsql security invoker set search_path = ''
as $$
declare v_id uuid; v_nome text := trim(coalesce(p_nome, ''));
begin
  if not (select public.pode_gerir_estoque()) then raise exception 'Somente a coordenação e o administrativo gerenciam o estoque.' using errcode = '42501'; end if;
  if length(v_nome) < 2 then raise exception 'Informe o nome do item.' using errcode = '23514'; end if;
  if p_categoria is null then raise exception 'Escolha a categoria.' using errcode = '23514'; end if;
  if p_unidade is null or p_unidade not in ('unidade', 'kg', 'g', 'litro', 'ml', 'pacote', 'caixa', 'fardo', 'lata', 'par', 'peça') then
    raise exception 'Unidade inválida.' using errcode = '23514';
  end if;
  if p_minimo is not null and p_minimo < 0 then raise exception 'O estoque mínimo não pode ser negativo.' using errcode = '23514'; end if;
  if p_id is null then
    insert into public.estoque_itens (nome, categoria_id, unidade, perecivel, estoque_minimo, ativo)
    values (v_nome, p_categoria, p_unidade, coalesce(p_perecivel, false), p_minimo, coalesce(p_ativo, true)) returning id into v_id;
  else
    update public.estoque_itens set nome = v_nome, categoria_id = p_categoria, unidade = p_unidade, perecivel = coalesce(p_perecivel, perecivel),
      estoque_minimo = p_minimo, ativo = coalesce(p_ativo, ativo)
    where id = p_id returning id into v_id;
  end if;
  if v_id is null then raise exception 'Item não encontrado.' using errcode = 'P0002'; end if;
  return v_id;
exception
  when unique_violation then raise exception 'Já existe um item com este nome.' using errcode = '23505';
end;
$$;

create or replace function public.salvar_estoque_destino(p_id uuid, p_nome text, p_tipo text, p_ativo boolean)
returns uuid language plpgsql security invoker set search_path = ''
as $$
declare v_id uuid; v_nome text := trim(coalesce(p_nome, ''));
begin
  if not (select public.pode_gerir_estoque()) then raise exception 'Somente a coordenação e o administrativo gerenciam o estoque.' using errcode = '42501'; end if;
  if length(v_nome) < 2 then raise exception 'Informe o nome do destino.' using errcode = '23514'; end if;
  if p_tipo is null or p_tipo not in ('consumo_interno', 'familia', 'bazar', 'descarte', 'outro') then
    raise exception 'Tipo de destino inválido.' using errcode = '23514';
  end if;
  if p_id is null then insert into public.estoque_destinos (nome, tipo, ativo) values (v_nome, p_tipo, coalesce(p_ativo, true)) returning id into v_id;
  else update public.estoque_destinos set nome = v_nome, tipo = p_tipo, ativo = coalesce(p_ativo, ativo) where id = p_id returning id into v_id; end if;
  if v_id is null then raise exception 'Destino não encontrado.' using errcode = 'P0002'; end if;
  return v_id;
exception
  when unique_violation then raise exception 'Já existe um destino com este nome.' using errcode = '23505';
end;
$$;

create or replace function public.registrar_entrada_estoque(
  p_item uuid, p_quantidade numeric, p_validade date, p_data date,
  p_origem_tipo text, p_doador text, p_observacao text
)
returns uuid language plpgsql security definer set search_path = '' set timezone = 'America/Sao_Paulo'
as $$
declare v_item public.estoque_itens%rowtype; v_lote uuid;
begin
  if not (select public.pode_usar_estoque()) then raise exception 'Seu perfil não registra movimentações de estoque.' using errcode = '42501'; end if;
  select * into v_item from public.estoque_itens where id = p_item and ativo;
  if not found then raise exception 'Item não encontrado ou desativado.' using errcode = 'P0002'; end if;
  if p_quantidade is null or p_quantidade <= 0 then raise exception 'Informe uma quantidade maior que zero.' using errcode = '23514'; end if;
  if coalesce(p_data, current_date) > current_date then raise exception 'A data da entrada não pode ser futura.' using errcode = '23514'; end if;
  if v_item.perecivel and p_validade is null then raise exception 'Informe a validade: este item é perecível.' using errcode = '23514'; end if;
  if p_origem_tipo is null or p_origem_tipo not in ('pessoa', 'empresa', 'campanha', 'compra', 'outro') then
    raise exception 'Informe a origem da entrada.' using errcode = '23514';
  end if;

  insert into public.estoque_lotes (item_id, validade) values (p_item, case when v_item.perecivel then p_validade end) returning id into v_lote;
  insert into public.estoque_movimentos (lote_id, item_id, tipo, quantidade, data, origem_tipo, doador, observacao)
  values (v_lote, p_item, 'entrada', p_quantidade, coalesce(p_data, current_date), p_origem_tipo,
          nullif(trim(p_doador), ''), nullif(trim(p_observacao), ''));
  return v_lote;
end;
$$;

notify pgrst, 'reload schema';
