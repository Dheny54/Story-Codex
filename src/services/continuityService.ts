import { Entity, Relation, TimelineEvent, ContinuityIssue } from '../types/codex';

export type AuditIssue = ContinuityIssue;

export interface AuditReport {
  score: number;
  errorsCount: number;
  warningsCount: number;
  infoCount: number;
  issues: ContinuityIssue[];
}

export function runContinuityAudit(
  entities: Entity[],
  relations: Relation[],
  timeline: TimelineEvent[]
): AuditReport {
  const issues: ContinuityIssue[] = [];
  const entityMap = new Map<string, Entity>();
  entities.forEach((e) => entityMap.set(e.id, e));

  // 1. Broken References in entity fields
  entities.forEach((entity) => {
    entity.sections.forEach((section) => {
      section.fields.forEach((field) => {
        if (field.type === 'reference' && field.value) {
          const targetId = String(field.value);
          if (!entityMap.has(targetId)) {
            issues.push({
              id: `broken_ref_${entity.id}_${field.id}`,
              type: 'broken_reference',
              severity: 'alerta',
              title: `Referência quebrada no campo "${field.label}"`,
              description: `A entidade "${entity.name}" referencia uma entidade inexistente ou excluída (ID: ${targetId}).`,
              entityId: entity.id,
              entityName: entity.name,
              targetId
            });
          }
        } else if (field.type === 'multi-reference' && Array.isArray(field.value)) {
          field.value.forEach((targetId: string) => {
            if (targetId && !entityMap.has(targetId)) {
              issues.push({
                id: `broken_mref_${entity.id}_${field.id}_${targetId}`,
                type: 'broken_reference',
                severity: 'alerta',
                title: `Referência quebrada no campo múltiplo "${field.label}"`,
                description: `A entidade "${entity.name}" referencia uma entidade inexistente (ID: ${targetId}).`,
                entityId: entity.id,
                entityName: entity.name,
                targetId
              });
            }
          });
        }
      });
    });
  });

  // 2. Broken References in Relations
  relations.forEach((rel) => {
    const hasSource = entityMap.has(rel.sourceEntityId);
    const hasTarget = entityMap.has(rel.targetEntityId);

    if (!hasSource || !hasTarget) {
      issues.push({
        id: `broken_rel_${rel.id}`,
        type: 'broken_reference',
        severity: 'alerta',
        title: `Relação com entidade inexistente`,
        description: `Uma relação do tipo "${rel.type}" aponta para entidades ausentes no projeto.`,
        targetId: !hasSource ? rel.sourceEntityId : rel.targetEntityId
      });
    }
  });

  // 3. Broken References in Timeline
  timeline.forEach((event) => {
    if (event.locationEntityId && !entityMap.has(event.locationEntityId)) {
      issues.push({
        id: `broken_time_loc_${event.id}`,
        type: 'broken_reference',
        severity: 'aviso',
        title: `Local inexistente no evento "${event.title}"`,
        description: `O evento cronológico cita um local que não existe mais na enciclopédia.`
      });
    }

    event.entityIds.forEach((entId) => {
      if (!entityMap.has(entId)) {
        issues.push({
          id: `broken_time_ent_${event.id}_${entId}`,
          type: 'broken_reference',
          severity: 'aviso',
          title: `Participante ausente no evento "${event.title}"`,
          description: `Um participante listado no evento não foi encontrado no projeto.`
        });
      }
    });

    if (!event.dateDisplay && !event.year) {
      issues.push({
        id: `undated_event_${event.id}`,
        type: 'undated_event',
        severity: 'informativo',
        title: `Evento cronológico sem datação`,
        description: `O evento "${event.title}" não possui ano nem datação definida.`
      });
    }
  });

  // 4. Entities without any relations
  const entitiesWithRelations = new Set<string>();
  relations.forEach((r) => {
    entitiesWithRelations.add(r.sourceEntityId);
    entitiesWithRelations.add(r.targetEntityId);
  });

  entities.forEach((entity) => {
    if (!entitiesWithRelations.has(entity.id) && entity.type === 'personagem') {
      issues.push({
        id: `no_rel_${entity.id}`,
        type: 'no_relations',
        severity: 'informativo',
        title: `Personagem sem relações registradas`,
        description: `"${entity.name}" ainda não possui laços, alianças ou conflitos conectados a outros personagens.`,
        entityId: entity.id,
        entityName: entity.name
      });
    }

    // 5. Provisional status
    if (entity.status === 'provisorio') {
      issues.push({
        id: `provisional_${entity.id}`,
        type: 'provisional_canon',
        severity: 'informativo',
        title: `Entidade em estado provisório`,
        description: `"${entity.name}" está marcada como provisória e ainda não foi canonizada.`,
        entityId: entity.id,
        entityName: entity.name
      });
    }

    // 6. Incomplete fields
    let filledCount = 0;
    let totalCount = 0;
    entity.sections.forEach((sec) => {
      sec.fields.forEach((f) => {
        totalCount++;
        if (f.value !== '' && f.value !== null && f.value !== undefined) {
          filledCount++;
        }
      });
    });

    if (totalCount > 4 && filledCount <= 2) {
      issues.push({
        id: `incomplete_${entity.id}`,
        type: 'empty_fields',
        severity: 'aviso',
        title: `Ficha com poucos dados preenchidos`,
        description: `"${entity.name}" possui a maioria dos campos vazios (${filledCount}/${totalCount} preenchidos).`,
        entityId: entity.id,
        entityName: entity.name
      });
    }
  });

  const errorsCount = issues.filter((i) => i.severity === 'alerta').length;
  const warningsCount = issues.filter((i) => i.severity === 'aviso').length;
  const infoCount = issues.filter((i) => i.severity === 'informativo').length;

  const totalDeduction = errorsCount * 15 + warningsCount * 5 + infoCount * 2;
  const score = Math.max(0, Math.min(100, 100 - totalDeduction));

  return {
    score,
    errorsCount,
    warningsCount,
    infoCount,
    issues
  };
}
