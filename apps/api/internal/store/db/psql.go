package db

import (
	"context"
	"errors"
	"fmt"
	"math"
	"time"

	"github.com/sb0rka/sb0rka/apps/api/internal/domain/model"
	corestore "github.com/sb0rka/sb0rka/packages/core/store"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

type PsqlDB struct {
	pool *pgxpool.Pool
}

// DatabasePasswordSecretName returns the generated secret name for a database password.
func DatabasePasswordSecretName(databasePublicID string) string {
	return fmt.Sprintf("DATABASE_%s_PASSWORD", databasePublicID)
}

// DatabasePasswordSecretDescription returns the generated secret description for a database password.
func DatabasePasswordSecretDescription(databaseName, databasePublicID string) string {
	return fmt.Sprintf("Password for database %s with ID %s", databaseName, databasePublicID)
}

// DatabaseSecretTag returns the system tag that links a database to its password secret.
func DatabaseSecretTag(databasePublicID, secretPublicID string) (string, string) {
	return "db_secret", fmt.Sprintf("%s_%s", databasePublicID, secretPublicID)
}

func NewPsqlDB(uri string, maxConns int, connMaxLifetime time.Duration) (*PsqlDB, error) {
	corePool, err := corestore.NewPool(uri, maxConns, connMaxLifetime)
	if err != nil {
		return nil, err
	}

	return &PsqlDB{pool: corePool.Pgx()}, nil
}

func (p *PsqlDB) TestConnection(ctx context.Context) error {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	return p.pool.Ping(ctx)
}

func (p *PsqlDB) Close() error {
	if p.pool != nil {
		p.pool.Close()
	}
	return nil
}

func (p *PsqlDB) GenerateResourceID(ctx context.Context) (uuid.UUID, error) {
	const query = `SELECT gen_random_uuid()`
	var id uuid.UUID
	if err := p.pool.QueryRow(ctx, query).Scan(&id); err != nil {
		return uuid.Nil, err
	}
	return id, nil
}

func (p *PsqlDB) GetSubjectKind(ctx context.Context, subjectID uuid.UUID) (string, error) {
	const query = `SELECT kind FROM auth.subjects WHERE id = $1`
	var kind string
	if err := p.pool.QueryRow(ctx, query, subjectID).Scan(&kind); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return "", ErrSubjectNotFound
		}
		return "", err
	}
	return kind, nil
}

func (p *PsqlDB) IsLiveSession(ctx context.Context, sessionID uuid.UUID, subjectID uuid.UUID) (bool, error) {
	const query = `SELECT auth.is_live_session($1, $2)`
	var ok bool
	if err := p.pool.QueryRow(ctx, query, sessionID, subjectID).Scan(&ok); err != nil {
		return false, err
	}
	return ok, nil
}

func (p *PsqlDB) GetSubjectPlan(ctx context.Context, subjectID uuid.UUID) (model.Plan, error) {
	const query = `
		SELECT p.id, p.name_en, p.name_ru, p.description_en, p.description_ru, p.code, p.kind, p.is_public, p.is_available, p.created_at, p.updated_at
		FROM subject_plans sp
		INNER JOIN plans p ON p.id = sp.plan_id
		WHERE sp.subject_id = $1
	`
	var out model.Plan
	if err := p.pool.QueryRow(ctx, query, subjectID).Scan(
		&out.ID,
		&out.NameEN,
		&out.NameRU,
		&out.DescriptionEN,
		&out.DescriptionRU,
		&out.Code,
		&out.Kind,
		&out.IsPublic,
		&out.IsAvailable,
		&out.CreatedAt,
		&out.UpdatedAt,
	); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return model.Plan{}, ErrSubjectPlanNotFound
		}
		return model.Plan{}, err
	}
	return out, nil
}

func (p *PsqlDB) GetSubjectPlanByKind(ctx context.Context, subjectID uuid.UUID, kind string) (model.Plan, error) {
	const query = `
		SELECT p.id, p.name_en, p.name_ru, p.description_en, p.description_ru, p.code, p.kind, p.is_public, p.is_available, p.created_at, p.updated_at
		FROM subject_plans sp
		INNER JOIN plans p ON p.id = sp.plan_id
		WHERE sp.subject_id = $1
		  AND p.kind = $2
	`
	var out model.Plan
	if err := p.pool.QueryRow(ctx, query, subjectID, kind).Scan(
		&out.ID,
		&out.NameEN,
		&out.NameRU,
		&out.DescriptionEN,
		&out.DescriptionRU,
		&out.Code,
		&out.Kind,
		&out.IsPublic,
		&out.IsAvailable,
		&out.CreatedAt,
		&out.UpdatedAt,
	); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return model.Plan{}, ErrSubjectPlanNotFound
		}
		return model.Plan{}, err
	}
	return out, nil
}

func (p *PsqlDB) EnsureSubjectPlan(ctx context.Context, subjectID uuid.UUID, planCode string, kind string) error {
	const existingQuery = `
		SELECT 1
		FROM subject_plans sp
		INNER JOIN plans p ON p.id = sp.plan_id
		WHERE sp.subject_id = $1
		  AND p.kind = $2
		LIMIT 1
	`
	var existing int
	if err := p.pool.QueryRow(ctx, existingQuery, subjectID, kind).Scan(&existing); err == nil {
		return nil
	} else if !errors.Is(err, pgx.ErrNoRows) {
		return err
	}

	planID, err := p.getPlanIDByCodeAndKind(ctx, planCode, kind)
	if err != nil {
		return err
	}

	const insertQuery = `
		INSERT INTO subject_plans (subject_id, plan_id)
		VALUES ($1, $2)
	`
	if _, err := p.pool.Exec(ctx, insertQuery, subjectID, planID); err != nil {
		// Конкурентный init мог вставить план между SELECT и INSERT — операция
		// идемпотентна, гонка на pk_subject_plans не ошибка.
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			return nil
		}
		return err
	}

	return nil
}

func (p *PsqlDB) GetProjectPlan(ctx context.Context, projectID uuid.UUID) (model.Plan, error) {
	const query = `
		SELECT p.id, p.name_en, p.name_ru, p.description_en, p.description_ru, p.code, p.kind, p.is_public, p.is_available, p.created_at, p.updated_at
		FROM projects pr
		INNER JOIN plans p ON p.id = pr.plan_id
		WHERE pr.id = $1
	`
	var out model.Plan
	if err := p.pool.QueryRow(ctx, query, projectID).Scan(
		&out.ID,
		&out.NameEN,
		&out.NameRU,
		&out.DescriptionEN,
		&out.DescriptionRU,
		&out.Code,
		&out.Kind,
		&out.IsPublic,
		&out.IsAvailable,
		&out.CreatedAt,
		&out.UpdatedAt,
	); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return model.Plan{}, ErrProjectNotFound
		}
		return model.Plan{}, err
	}
	return out, nil
}

func (p *PsqlDB) GetPlan(ctx context.Context, planID uuid.UUID, subjectID uuid.UUID) (model.Plan, error) {
	const query = `
		SELECT p.id, p.name_en, p.name_ru, p.description_en, p.description_ru, p.code, p.kind, p.is_public, p.is_available, p.created_at, p.updated_at
		FROM plans p
		WHERE p.id = $1
		  AND (
			(p.is_public = true AND p.is_available = true)
			OR EXISTS (
				SELECT 1 FROM subject_plans sp
				WHERE sp.plan_id = p.id AND sp.subject_id = $2
			)
			OR EXISTS (
				SELECT 1 FROM projects pr
				INNER JOIN project_members pm ON pm.project_id = pr.id
				WHERE pr.plan_id = p.id AND pm.subject_id = $2
			)
		  )
	`
	var out model.Plan
	if err := p.pool.QueryRow(ctx, query, planID, subjectID).Scan(
		&out.ID,
		&out.NameEN,
		&out.NameRU,
		&out.DescriptionEN,
		&out.DescriptionRU,
		&out.Code,
		&out.Kind,
		&out.IsPublic,
		&out.IsAvailable,
		&out.CreatedAt,
		&out.UpdatedAt,
	); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return model.Plan{}, ErrPlanNotFound
		}
		return model.Plan{}, err
	}
	return out, nil
}

func (p *PsqlDB) ListPublicPlans(ctx context.Context) ([]model.Plan, error) {
	const query = `
		SELECT id, name_en, name_ru, description_en, description_ru, code, kind, is_public, is_available, created_at, updated_at
		FROM plans
		WHERE is_public = true AND is_available = true
		ORDER BY kind, name_en
	`
	rows, err := p.pool.Query(ctx, query)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]model.Plan, 0)
	for rows.Next() {
		var plan model.Plan
		if err := rows.Scan(
			&plan.ID,
			&plan.NameEN,
			&plan.NameRU,
			&plan.DescriptionEN,
			&plan.DescriptionRU,
			&plan.Code,
			&plan.Kind,
			&plan.IsPublic,
			&plan.IsAvailable,
			&plan.CreatedAt,
			&plan.UpdatedAt,
		); err != nil {
			return nil, err
		}
		out = append(out, plan)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return out, nil
}

func (p *PsqlDB) getPlanIDByCodeAndKind(ctx context.Context, code string, kind string) (uuid.UUID, error) {
	const query = `
		SELECT id
		FROM plans
		WHERE code = $1
		  AND kind = $2
		  AND is_available = true
	`
	var id uuid.UUID
	if err := p.pool.QueryRow(ctx, query, code, kind).Scan(&id); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return uuid.Nil, ErrPlanNotFound
		}
		return uuid.Nil, err
	}
	return id, nil
}

func (p *PsqlDB) ResolvePlanID(ctx context.Context, code, kind string) (uuid.UUID, error) {
	return p.getPlanIDByCodeAndKind(ctx, code, kind)
}

func (p *PsqlDB) CreateProject(ctx context.Context, ownerSubjectID uuid.UUID, billingSubjectID uuid.UUID, planID uuid.UUID, name string, description *string) (model.Project, error) {
	tx, err := p.pool.Begin(ctx)
	if err != nil {
		return model.Project{}, err
	}
	defer tx.Rollback(ctx)

	const insertProjectQuery = `
		INSERT INTO projects (plan_id, owner_subject_id, billing_subject_id, name, description, is_active)
		VALUES ($1, $2, $3, $4, $5, $6)
		RETURNING id, public_id, owner_subject_id, billing_subject_id, plan_id, name, description, is_active, created_at, updated_at
	`
	var project model.Project
	if err := tx.QueryRow(ctx, insertProjectQuery, planID, ownerSubjectID, billingSubjectID, name, description, true).Scan(
		&project.ID,
		&project.PublicID,
		&project.OwnerSubjectID,
		&project.BillingSubjectID,
		&project.PlanID,
		&project.Name,
		&project.Description,
		&project.IsActive,
		&project.CreatedAt,
		&project.UpdatedAt,
	); err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			return model.Project{}, ErrProjectAlreadyExists
		}
		return model.Project{}, err
	}

	const insertOwnerMemberQuery = `
		INSERT INTO project_members (project_id, subject_id, role)
		VALUES ($1, $2, $3)
	`
	// Membership is the billed user. An organization owns the project but is not a member.
	if _, err := tx.Exec(ctx, insertOwnerMemberQuery, project.ID, billingSubjectID, model.PrjMemberRoleOwner); err != nil {
		return model.Project{}, err
	}

	if err := tx.Commit(ctx); err != nil {
		return model.Project{}, err
	}
	return project, nil
}

func (p *PsqlDB) GetProject(ctx context.Context, id uuid.UUID) (model.Project, error) {
	const query = `
		SELECT id, public_id, owner_subject_id, billing_subject_id, plan_id, name, description, is_active, created_at, updated_at
		FROM projects
		WHERE id = $1
	`
	var project model.Project
	if err := p.pool.QueryRow(ctx, query, id).Scan(
		&project.ID,
		&project.PublicID,
		&project.OwnerSubjectID,
		&project.BillingSubjectID,
		&project.PlanID,
		&project.Name,
		&project.Description,
		&project.IsActive,
		&project.CreatedAt,
		&project.UpdatedAt,
	); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return model.Project{}, ErrProjectNotFound
		}
		return model.Project{}, err
	}
	return project, nil
}

func (p *PsqlDB) ListProjectsBySubject(ctx context.Context, subjectID uuid.UUID) ([]model.Project, error) {
	const query = `
		SELECT pr.id, pr.public_id, pr.owner_subject_id, pr.billing_subject_id, pr.plan_id, pr.name, pr.description, pr.is_active, pr.created_at, pr.updated_at
		FROM project_members pm
		INNER JOIN projects pr ON pr.id = pm.project_id
		WHERE pm.subject_id = $1
		ORDER BY pr.created_at DESC
	`
	rows, err := p.pool.Query(ctx, query, subjectID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]model.Project, 0)
	for rows.Next() {
		var project model.Project
		if err := rows.Scan(
			&project.ID,
			&project.PublicID,
			&project.OwnerSubjectID,
			&project.BillingSubjectID,
			&project.PlanID,
			&project.Name,
			&project.Description,
			&project.IsActive,
			&project.CreatedAt,
			&project.UpdatedAt,
		); err != nil {
			return nil, err
		}
		out = append(out, project)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return out, nil
}

func (p *PsqlDB) UpdateProject(ctx context.Context, id uuid.UUID, name *string, description *string) (model.Project, error) {
	const query = `
		UPDATE projects
		SET
			name = COALESCE($2, name),
			description = COALESCE($3, description),
			updated_at = NOW()
		WHERE id = $1
		RETURNING id, public_id, owner_subject_id, billing_subject_id, plan_id, name, description, is_active, created_at, updated_at
	`
	var project model.Project
	if err := p.pool.QueryRow(ctx, query, id, name, description).Scan(
		&project.ID,
		&project.PublicID,
		&project.OwnerSubjectID,
		&project.BillingSubjectID,
		&project.PlanID,
		&project.Name,
		&project.Description,
		&project.IsActive,
		&project.CreatedAt,
		&project.UpdatedAt,
	); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return model.Project{}, ErrProjectNotFound
		}
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			return model.Project{}, ErrProjectAlreadyExists
		}
		return model.Project{}, err
	}
	return project, nil
}

func (p *PsqlDB) DeleteProject(ctx context.Context, id uuid.UUID) error {
	const query = `DELETE FROM projects WHERE id = $1`
	cmd, err := p.pool.Exec(ctx, query, id)
	if err != nil {
		return err
	}
	if cmd.RowsAffected() == 0 {
		return ErrProjectNotFound
	}
	return nil
}

func (p *PsqlDB) GetProjectMember(ctx context.Context, projectID uuid.UUID, subjectID uuid.UUID) (model.ProjectMember, error) {
	const query = `
		SELECT project_id, subject_id, role, created_at, updated_at
		FROM project_members
		WHERE project_id = $1 AND subject_id = $2
	`
	var out model.ProjectMember
	if err := p.pool.QueryRow(ctx, query, projectID, subjectID).Scan(
		&out.ProjectID,
		&out.SubjectID,
		&out.Role,
		&out.CreatedAt,
		&out.UpdatedAt,
	); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return model.ProjectMember{}, ErrProjectMemberNotFound
		}
		return model.ProjectMember{}, err
	}
	return out, nil
}

func (p *PsqlDB) GetProjectMemberByPublicID(ctx context.Context, projectPublicID string, subjectID uuid.UUID) (model.ProjectMember, error) {
	const query = `
		SELECT pm.project_id, pm.subject_id, pm.role, pm.created_at, pm.updated_at
		FROM project_members pm
		JOIN projects p ON p.id = pm.project_id
		WHERE p.public_id = $1 AND pm.subject_id = $2
	`
	var out model.ProjectMember
	if err := p.pool.QueryRow(ctx, query, projectPublicID, subjectID).Scan(
		&out.ProjectID, &out.SubjectID, &out.Role, &out.CreatedAt, &out.UpdatedAt,
	); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return model.ProjectMember{}, ErrProjectMemberNotFound
		}
		return model.ProjectMember{}, err
	}
	return out, nil
}

func (p *PsqlDB) ListProjectMembers(ctx context.Context, projectID uuid.UUID) ([]model.ProjectMember, error) {
	const query = `
		SELECT project_id, subject_id, role, created_at, updated_at
		FROM project_members
		WHERE project_id = $1
		ORDER BY role DESC, created_at ASC
	`
	rows, err := p.pool.Query(ctx, query, projectID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]model.ProjectMember, 0)
	for rows.Next() {
		var m model.ProjectMember
		if err := rows.Scan(&m.ProjectID, &m.SubjectID, &m.Role, &m.CreatedAt, &m.UpdatedAt); err != nil {
			return nil, err
		}
		out = append(out, m)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return out, nil
}

func (p *PsqlDB) AddProjectMember(ctx context.Context, projectID uuid.UUID, subjectID uuid.UUID, role string) (model.ProjectMember, error) {
	kind, err := p.GetSubjectKind(ctx, subjectID)
	if err != nil {
		return model.ProjectMember{}, err
	}
	// Organizations own projects; they are never project members. Additional
	// kinds (agent, service_account) can be added to this allowlist later.
	switch kind {
	case "user":
	default:
		return model.ProjectMember{}, ErrSubjectKindMismatch
	}

	const query = `
		INSERT INTO project_members (project_id, subject_id, role)
		VALUES ($1, $2, $3)
		RETURNING project_id, subject_id, role, created_at, updated_at
	`
	var out model.ProjectMember
	if err := p.pool.QueryRow(ctx, query, projectID, subjectID, role).Scan(
		&out.ProjectID,
		&out.SubjectID,
		&out.Role,
		&out.CreatedAt,
		&out.UpdatedAt,
	); err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			return model.ProjectMember{}, ErrProjectMemberExists
		}
		return model.ProjectMember{}, err
	}
	return out, nil
}

func (p *PsqlDB) UpdateProjectMemberRole(ctx context.Context, projectID uuid.UUID, subjectID uuid.UUID, role string) (model.ProjectMember, error) {
	tx, err := p.pool.Begin(ctx)
	if err != nil {
		return model.ProjectMember{}, err
	}
	defer tx.Rollback(ctx)

	if err := lockProjectForOwnerInvariant(ctx, tx, projectID); err != nil {
		return model.ProjectMember{}, err
	}

	currentRole, err := getProjectMemberRoleForUpdate(ctx, tx, projectID, subjectID)
	if err != nil {
		return model.ProjectMember{}, err
	}
	if currentRole == model.PrjMemberRoleOwner && role != model.PrjMemberRoleOwner {
		ownerCount, err := countProjectOwners(ctx, tx, projectID)
		if err != nil {
			return model.ProjectMember{}, err
		}
		if ownerCount <= 1 {
			return model.ProjectMember{}, ErrLastOwner
		}
	}

	const query = `
		UPDATE project_members
		SET role = $3, updated_at = NOW()
		WHERE project_id = $1 AND subject_id = $2
		RETURNING project_id, subject_id, role, created_at, updated_at
	`
	var out model.ProjectMember
	if err := tx.QueryRow(ctx, query, projectID, subjectID, role).Scan(
		&out.ProjectID,
		&out.SubjectID,
		&out.Role,
		&out.CreatedAt,
		&out.UpdatedAt,
	); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return model.ProjectMember{}, ErrProjectMemberNotFound
		}
		return model.ProjectMember{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return model.ProjectMember{}, err
	}
	return out, nil
}

func (p *PsqlDB) RemoveProjectMember(ctx context.Context, projectID uuid.UUID, subjectID uuid.UUID) error {
	tx, err := p.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	if err := lockProjectForOwnerInvariant(ctx, tx, projectID); err != nil {
		return err
	}

	currentRole, err := getProjectMemberRoleForUpdate(ctx, tx, projectID, subjectID)
	if err != nil {
		return err
	}
	if currentRole == model.PrjMemberRoleOwner {
		ownerCount, err := countProjectOwners(ctx, tx, projectID)
		if err != nil {
			return err
		}
		if ownerCount <= 1 {
			return ErrLastOwner
		}
	}
	if currentRole == model.PrjMemberRoleAgent {
		if _, err := tx.Exec(ctx, `
			DELETE FROM secret_agent_keys
			WHERE project_id = $1 AND agent_subject_id = $2`, projectID, subjectID); err != nil {
			return err
		}
	}

	const query = `DELETE FROM project_members WHERE project_id = $1 AND subject_id = $2`
	cmd, err := tx.Exec(ctx, query, projectID, subjectID)
	if err != nil {
		return err
	}
	if cmd.RowsAffected() == 0 {
		return ErrProjectMemberNotFound
	}
	if err := tx.Commit(ctx); err != nil {
		return err
	}
	return nil
}

type txQuerier interface {
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

func lockProjectForOwnerInvariant(ctx context.Context, q txQuerier, projectID uuid.UUID) error {
	const query = `SELECT id FROM projects WHERE id = $1 FOR UPDATE`
	var id uuid.UUID
	if err := q.QueryRow(ctx, query, projectID).Scan(&id); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrProjectNotFound
		}
		return err
	}
	return nil
}

func getProjectMemberRoleForUpdate(ctx context.Context, q txQuerier, projectID uuid.UUID, subjectID uuid.UUID) (string, error) {
	const query = `
		SELECT role
		FROM project_members
		WHERE project_id = $1 AND subject_id = $2
		FOR UPDATE
	`
	var role string
	if err := q.QueryRow(ctx, query, projectID, subjectID).Scan(&role); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return "", ErrProjectMemberNotFound
		}
		return "", err
	}
	return role, nil
}

func countProjectOwners(ctx context.Context, q txQuerier, projectID uuid.UUID) (int, error) {
	const query = `
		SELECT COUNT(*)
		FROM project_members
		WHERE project_id = $1 AND role = 'owner'
	`
	var count int
	if err := q.QueryRow(ctx, query, projectID).Scan(&count); err != nil {
		return 0, err
	}
	return count, nil
}

func (p *PsqlDB) ListResources(ctx context.Context, projectID uuid.UUID) ([]model.Resource, error) {
	const query = `
		SELECT
			r.id,
			r.public_id,
			r.project_id,
			r.kind,
			r.created_at,
			r.updated_at,
			rs.runtime_state,
			rs.created_at,
			rs.updated_at
		FROM resources r
		LEFT JOIN resource_states rs ON rs.resource_id = r.id
		WHERE r.project_id = $1
		ORDER BY r.created_at DESC
	`
	rows, err := p.pool.Query(ctx, query, projectID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]model.Resource, 0)
	for rows.Next() {
		var res model.Resource
		var runtimeState *string
		var stateCreatedAt *time.Time
		var stateUpdatedAt *time.Time
		if err := rows.Scan(
			&res.ID,
			&res.PublicID,
			&res.ProjectID,
			&res.Kind,
			&res.CreatedAt,
			&res.UpdatedAt,
			&runtimeState,
			&stateCreatedAt,
			&stateUpdatedAt,
		); err != nil {
			return nil, err
		}
		if runtimeState != nil && stateCreatedAt != nil && stateUpdatedAt != nil {
			res.ResourceState = &model.ResourceState{
				ResourceID:   res.ID,
				RuntimeState: *runtimeState,
				CreatedAt:    *stateCreatedAt,
				UpdatedAt:    *stateUpdatedAt,
			}
		}
		out = append(out, res)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return out, nil
}

func (p *PsqlDB) GetResource(ctx context.Context, projectID uuid.UUID, resourceID uuid.UUID) (model.Resource, error) {
	const query = `
		SELECT
			r.id,
			r.public_id,
			r.project_id,
			r.kind,
			r.created_at,
			r.updated_at,
			rs.runtime_state,
			rs.created_at,
			rs.updated_at
		FROM resources r
		LEFT JOIN resource_states rs ON rs.resource_id = r.id
		WHERE r.project_id = $1
		  AND r.id = $2
	`
	var res model.Resource
	var runtimeState *string
	var stateCreatedAt *time.Time
	var stateUpdatedAt *time.Time
	if err := p.pool.QueryRow(ctx, query, projectID, resourceID).Scan(
		&res.ID,
		&res.PublicID,
		&res.ProjectID,
		&res.Kind,
		&res.CreatedAt,
		&res.UpdatedAt,
		&runtimeState,
		&stateCreatedAt,
		&stateUpdatedAt,
	); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return model.Resource{}, ErrResourceNotFound
		}
		return model.Resource{}, err
	}
	if runtimeState != nil && stateCreatedAt != nil && stateUpdatedAt != nil {
		res.ResourceState = &model.ResourceState{
			ResourceID:   res.ID,
			RuntimeState: *runtimeState,
			CreatedAt:    *stateCreatedAt,
			UpdatedAt:    *stateUpdatedAt,
		}
	}
	return res, nil
}

func (p *PsqlDB) CreateDatabase(ctx context.Context, params CreateDatabaseParams) (model.DBInstance, model.Secret, model.SecretVersion, error) {
	tx, err := p.pool.Begin(ctx)
	if err != nil {
		return model.DBInstance{}, model.Secret{}, model.SecretVersion{}, err
	}
	defer tx.Rollback(ctx)

	const createResourceQuery = `
		INSERT INTO resources (id, project_id, kind)
		VALUES ($1, $2, 'dbi')
		RETURNING id, public_id
	`
	var resourceID uuid.UUID
	var resourcePublicID string
	if err := tx.QueryRow(ctx, createResourceQuery, params.DBID, params.ProjectID).Scan(&resourceID, &resourcePublicID); err != nil {
		return model.DBInstance{}, model.Secret{}, model.SecretVersion{}, err
	}

	const createDBQuery = `
		INSERT INTO dbis (project_id, resource_id, engine, name, normalized_name, desired_runtime_state, description)
		VALUES ($1, $2, 'postgresql', $3, $4, 'running', $5)
		RETURNING resource_id, engine, name, normalized_name, desired_runtime_state, description
	`
	dbRow := model.DBInstance{ProjectID: params.ProjectID, PublicID: resourcePublicID}
	if err := tx.QueryRow(ctx, createDBQuery, params.ProjectID, resourceID, params.Name, params.NormalizedName, params.Description).Scan(
		&dbRow.ResourceID,
		&dbRow.Engine,
		&dbRow.Name,
		&dbRow.NormalizedName,
		&dbRow.DesiredRuntimeState,
		&dbRow.Description,
	); err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			return model.DBInstance{}, model.Secret{}, model.SecretVersion{}, ErrDatabaseAlreadyExists
		}
		return model.DBInstance{}, model.Secret{}, model.SecretVersion{}, err
	}

	const createSecretResourceQuery = `
		INSERT INTO resources (id, project_id, kind)
		VALUES ($1, $2, 'secret')
		RETURNING id, public_id
	`
	var secretResourceID uuid.UUID
	var secretPublicID string
	if err := tx.QueryRow(ctx, createSecretResourceQuery, params.SecretID, params.ProjectID).Scan(&secretResourceID, &secretPublicID); err != nil {
		return model.DBInstance{}, model.Secret{}, model.SecretVersion{}, err
	}

	secretName := DatabasePasswordSecretName(dbRow.PublicID)
	secretDescription := DatabasePasswordSecretDescription(dbRow.Name, dbRow.PublicID)

	const createSecretQuery = `
		INSERT INTO secrets (project_id, resource_id, name, description, payload_kind, protection_class, current_version_no, created_by_subject_id)
		VALUES ($1, $2, $3, $4, $5, $6, 1, $7)
		RETURNING project_id, resource_id, name, description, payload_kind, protection_class, current_version_no, created_by_subject_id, created_at, updated_at, scheduled_destroy_at,
		          (SELECT kind FROM auth.subjects WHERE id = secrets.created_by_subject_id)
	`
	secret := model.Secret{PublicID: secretPublicID}
	if err := tx.QueryRow(ctx, createSecretQuery, params.ProjectID, secretResourceID, secretName, &secretDescription, model.SecretPayloadKindText, model.SecretProtectionClassServerManaged, params.ActorSubjectID).Scan(
		&secret.ProjectID,
		&secret.ResourceID,
		&secret.Name,
		&secret.Description,
		&secret.PayloadKind,
		&secret.ProtectionClass,
		&secret.CurrentVersionNo,
		&secret.CreatedBySubjectID,
		&secret.CreatedAt,
		&secret.UpdatedAt,
		&secret.ScheduledDestroyAt,
		&secret.CreatedBySubjectKind,
	); err != nil {
		return model.DBInstance{}, model.Secret{}, model.SecretVersion{}, err
	}

	const createSecretVersionQuery = `
		INSERT INTO secret_versions (project_id, secret_id, version_no, state, created_by_subject_id)
		VALUES ($1, $2, 1, 'active', $3)
		RETURNING project_id, secret_id, version_no, state, created_by_subject_id, created_at, updated_at, disabled_at
	`
	var version model.SecretVersion
	if err := tx.QueryRow(ctx, createSecretVersionQuery, params.ProjectID, secretResourceID, params.ActorSubjectID).Scan(
		&version.ProjectID,
		&version.SecretID,
		&version.VersionNo,
		&version.State,
		&version.CreatedBySubjectID,
		&version.CreatedAt,
		&version.UpdatedAt,
		&version.DisabledAt,
	); err != nil {
		return model.DBInstance{}, model.Secret{}, model.SecretVersion{}, err
	}

	const createSecretMaterialQuery = `
		INSERT INTO secret_version_materials (
			project_id, secret_id, version_no, encryption_key_id,
			crypto_provider, crypto_envelope_version, content_algorithm,
			aad_context, encrypted_message
		)
		VALUES ($1, $2, 1, $3, $4, $5, $6, $7::jsonb, $8)
	`
	if _, err := tx.Exec(ctx, createSecretMaterialQuery,
		params.ProjectID,
		secretResourceID,
		params.EncryptionKeyID,
		params.CryptoProvider,
		params.CryptoEnvelopeVersion,
		params.ContentAlgorithm,
		string(params.AADContext),
		params.EncryptedMessage,
	); err != nil {
		return model.DBInstance{}, model.Secret{}, model.SecretVersion{}, err
	}

	const createDBVerifierQuery = `
		INSERT INTO dbi_verifiers (project_id, dbi_id, password_secret_id, password_verifier, password_desired_version, password_desired_state)
		VALUES ($1, $2, $3, $4, $5, 'present')
	`
	if _, err := tx.Exec(ctx, createDBVerifierQuery, params.ProjectID, dbRow.ResourceID, secret.ResourceID, params.PasswordVerifier, version.VersionNo); err != nil {
		return model.DBInstance{}, model.Secret{}, model.SecretVersion{}, err
	}

	tagKey, tagValue := DatabaseSecretTag(dbRow.PublicID, secret.PublicID)
	const createTagQuery = `
		INSERT INTO tags (project_id, tag_key, tag_value, color, is_system, is_readonly)
		VALUES ($1, $2, $3, NULL, true, true)
		RETURNING id
	`
	var tagID int64
	if err := tx.QueryRow(ctx, createTagQuery, params.ProjectID, tagKey, tagValue).Scan(&tagID); err != nil {
		return model.DBInstance{}, model.Secret{}, model.SecretVersion{}, err
	}

	const attachTagQuery = `
		INSERT INTO resource_tags (project_id, resource_id, tag_id)
		VALUES ($1, $2, $3)
	`
	if _, err := tx.Exec(ctx, attachTagQuery, params.ProjectID, dbRow.ResourceID, tagID); err != nil {
		return model.DBInstance{}, model.Secret{}, model.SecretVersion{}, err
	}
	if _, err := tx.Exec(ctx, attachTagQuery, params.ProjectID, secret.ResourceID, tagID); err != nil {
		return model.DBInstance{}, model.Secret{}, model.SecretVersion{}, err
	}

	if err := tx.Commit(ctx); err != nil {
		return model.DBInstance{}, model.Secret{}, model.SecretVersion{}, err
	}
	return dbRow, secret, version, nil
}

func (p *PsqlDB) ListDatabases(ctx context.Context, projectID uuid.UUID) ([]model.DBInstance, error) {
	const query = `
		SELECT
			d.resource_id,
			r.public_id,
			d.engine,
			d.name,
			d.normalized_name,
			d.desired_runtime_state,
			d.description,
			rs.runtime_state,
			rs.created_at,
			rs.updated_at
		FROM dbis d
		INNER JOIN resources r ON r.id = d.resource_id
		LEFT JOIN resource_states rs ON rs.resource_id = r.id
		WHERE r.project_id = $1
		  AND r.kind = 'dbi'
		ORDER BY d.resource_id DESC
	`
	rows, err := p.pool.Query(ctx, query, projectID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]model.DBInstance, 0)
	for rows.Next() {
		row := model.DBInstance{ProjectID: projectID}
		var runtimeState *string
		var stateCreatedAt *time.Time
		var stateUpdatedAt *time.Time
		if err := rows.Scan(
			&row.ResourceID,
			&row.PublicID,
			&row.Engine,
			&row.Name,
			&row.NormalizedName,
			&row.DesiredRuntimeState,
			&row.Description,
			&runtimeState,
			&stateCreatedAt,
			&stateUpdatedAt,
		); err != nil {
			return nil, err
		}
		if runtimeState != nil && stateCreatedAt != nil && stateUpdatedAt != nil {
			row.ResourceState = &model.ResourceState{
				ResourceID:   row.ResourceID,
				RuntimeState: *runtimeState,
				CreatedAt:    *stateCreatedAt,
				UpdatedAt:    *stateUpdatedAt,
			}
		}
		out = append(out, row)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return out, nil
}

func (p *PsqlDB) GetDatabase(ctx context.Context, _ uuid.UUID, projectID uuid.UUID, resourceID uuid.UUID) (model.DBInstance, error) {
	return p.getDatabase(ctx, projectID, "r.id = $2", resourceID)
}

func (p *PsqlDB) GetDatabaseByPublicID(ctx context.Context, _ uuid.UUID, projectID uuid.UUID, resourcePublicID string) (model.DBInstance, error) {
	return p.getDatabase(ctx, projectID, "r.public_id = $2", resourcePublicID)
}

func (p *PsqlDB) getDatabase(ctx context.Context, projectID uuid.UUID, predicate string, identifier any) (model.DBInstance, error) {
	const query = `
		SELECT
			d.resource_id,
			r.public_id,
			d.engine,
			d.name,
			d.normalized_name,
			d.desired_runtime_state,
			d.description,
			rs.runtime_state,
			rs.created_at,
			rs.updated_at
		FROM dbis d
		JOIN resources r ON r.id = d.resource_id
		LEFT JOIN resource_states rs ON rs.resource_id = r.id
		WHERE r.project_id = $1
		  AND %s
		  AND r.kind = 'dbi'
	`
	dbRow := model.DBInstance{ProjectID: projectID}
	var runtimeState *string
	var stateCreatedAt *time.Time
	var stateUpdatedAt *time.Time
	if err := p.pool.QueryRow(ctx, fmt.Sprintf(query, predicate), projectID, identifier).Scan(
		&dbRow.ResourceID,
		&dbRow.PublicID,
		&dbRow.Engine,
		&dbRow.Name,
		&dbRow.NormalizedName,
		&dbRow.DesiredRuntimeState,
		&dbRow.Description,
		&runtimeState,
		&stateCreatedAt,
		&stateUpdatedAt,
	); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return model.DBInstance{}, ErrResourceNotFound
		}
		return model.DBInstance{}, err
	}
	if runtimeState != nil && stateCreatedAt != nil && stateUpdatedAt != nil {
		dbRow.ResourceState = &model.ResourceState{
			ResourceID:   dbRow.ResourceID,
			RuntimeState: *runtimeState,
			CreatedAt:    *stateCreatedAt,
			UpdatedAt:    *stateUpdatedAt,
		}
	}
	return dbRow, nil
}

func (p *PsqlDB) UpdateDatabase(ctx context.Context, projectID uuid.UUID, resourcePublicID string, name *string, description *string) (model.DBInstance, error) {
	const query = `
		WITH updated_db AS (
			UPDATE dbis d
			SET
				name = COALESCE($3, d.name),
				description = COALESCE($4, d.description)
			FROM resources r
			WHERE d.resource_id = r.id
			  AND r.project_id = $1
			  AND r.public_id = $2
			  AND r.kind = 'dbi'
			RETURNING d.resource_id, r.public_id, d.engine, d.name, d.normalized_name, d.desired_runtime_state, d.description
		)
		SELECT resource_id, public_id, engine, name, normalized_name, desired_runtime_state, description
		FROM updated_db
	`
	row := model.DBInstance{ProjectID: projectID}
	if err := p.pool.QueryRow(ctx, query, projectID, resourcePublicID, name, description).Scan(
		&row.ResourceID,
		&row.PublicID,
		&row.Engine,
		&row.Name,
		&row.NormalizedName,
		&row.DesiredRuntimeState,
		&row.Description,
	); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return model.DBInstance{}, ErrResourceNotFound
		}
		return model.DBInstance{}, err
	}
	return row, nil
}

func (p *PsqlDB) SetDatabaseDesiredRuntimeState(ctx context.Context, projectID uuid.UUID, resourcePublicID string, desiredRuntimeState string) (model.DBInstance, error) {
	const query = `
		WITH updated_db AS (
			UPDATE dbis d
			SET desired_runtime_state = $3
			FROM resources r
			WHERE d.resource_id = r.id
			  AND r.project_id = $1
			  AND r.public_id = $2
			  AND r.kind = 'dbi'
			RETURNING d.resource_id, r.public_id, d.engine, d.name, d.normalized_name, d.desired_runtime_state, d.description
		)
		SELECT resource_id, public_id, engine, name, normalized_name, desired_runtime_state, description
		FROM updated_db
	`
	row := model.DBInstance{ProjectID: projectID}
	if err := p.pool.QueryRow(ctx, query, projectID, resourcePublicID, desiredRuntimeState).Scan(
		&row.ResourceID,
		&row.PublicID,
		&row.Engine,
		&row.Name,
		&row.NormalizedName,
		&row.DesiredRuntimeState,
		&row.Description,
	); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return model.DBInstance{}, ErrResourceNotFound
		}
		return model.DBInstance{}, err
	}
	return row, nil
}

func (p *PsqlDB) GetDatabaseConnParams(ctx context.Context, projectID uuid.UUID, resourcePublicID string) (model.DBInstance, model.Secret, error) {
	dbRow, err := p.GetDatabaseByPublicID(ctx, uuid.Nil, projectID, resourcePublicID)
	if err != nil {
		return model.DBInstance{}, model.Secret{}, err
	}

	const query = `
		SELECT password_secret_id
		FROM dbi_verifiers
		WHERE project_id = $1 AND dbi_id = $2
	`
	var secretID uuid.UUID
	if err := p.pool.QueryRow(ctx, query, projectID, dbRow.ResourceID).Scan(&secretID); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return model.DBInstance{}, model.Secret{}, ErrResourceNotFound
		}
		return model.DBInstance{}, model.Secret{}, err
	}

	secret, err := p.GetSecret(ctx, projectID, secretID)
	if err != nil {
		return model.DBInstance{}, model.Secret{}, err
	}
	return dbRow, secret, nil
}

func (p *PsqlDB) ClaimDatabaseTermination(ctx context.Context, projectID uuid.UUID, resourcePublicID string) (model.DBInstance, model.DBInstanceVerifier, error) {
	tx, err := p.pool.Begin(ctx)
	if err != nil {
		return model.DBInstance{}, model.DBInstanceVerifier{}, err
	}
	defer tx.Rollback(ctx)

	const updateDBQuery = `
		UPDATE dbis d
		SET desired_runtime_state = 'terminated'
		FROM resources r
		WHERE d.resource_id = r.id
		  AND r.project_id = $1
		  AND r.public_id = $2
		  AND r.kind = 'dbi'
		RETURNING d.resource_id, r.public_id, d.engine, d.name, d.normalized_name, d.desired_runtime_state, d.description
	`
	dbRow := model.DBInstance{ProjectID: projectID}
	if err := tx.QueryRow(ctx, updateDBQuery, projectID, resourcePublicID).Scan(
		&dbRow.ResourceID,
		&dbRow.PublicID,
		&dbRow.Engine,
		&dbRow.Name,
		&dbRow.NormalizedName,
		&dbRow.DesiredRuntimeState,
		&dbRow.Description,
	); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return model.DBInstance{}, model.DBInstanceVerifier{}, ErrResourceNotFound
		}
		return model.DBInstance{}, model.DBInstanceVerifier{}, err
	}

	const updateVerifierQuery = `
		UPDATE dbi_verifiers
		SET password_desired_state = 'absent'
		WHERE project_id = $1
		  AND dbi_id = $2
		RETURNING project_id, dbi_id, password_secret_id, password_verifier, password_desired_version, password_desired_state
	`
	var verifier model.DBInstanceVerifier
	if err := tx.QueryRow(ctx, updateVerifierQuery, projectID, dbRow.ResourceID).Scan(
		&verifier.ProjectID,
		&verifier.DBInstanceID,
		&verifier.PasswordSecretID,
		&verifier.PasswordVerifier,
		&verifier.PasswordDesiredVersion,
		&verifier.PasswordDesiredState,
	); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return model.DBInstance{}, model.DBInstanceVerifier{}, ErrResourceNotFound
		}
		return model.DBInstance{}, model.DBInstanceVerifier{}, err
	}

	if err := tx.Commit(ctx); err != nil {
		return model.DBInstance{}, model.DBInstanceVerifier{}, err
	}
	return dbRow, verifier, nil
}

func (p *PsqlDB) CreateSecretWithInitialVersion(ctx context.Context, params CreateSecretWithInitialVersionParams) (model.Secret, model.SecretVersion, error) {
	tx, err := p.pool.Begin(ctx)
	if err != nil {
		return model.Secret{}, model.SecretVersion{}, err
	}
	defer tx.Rollback(ctx)

	const createResourceQuery = `
		INSERT INTO resources (id, project_id, kind)
		VALUES ($1, $2, 'secret')
		RETURNING id, public_id
	`
	var resourceID uuid.UUID
	var resourcePublicID string
	if err := tx.QueryRow(ctx, createResourceQuery, params.SecretID, params.ProjectID).Scan(&resourceID, &resourcePublicID); err != nil {
		return model.Secret{}, model.SecretVersion{}, err
	}

	const createSecretQuery = `
		INSERT INTO secrets (project_id, resource_id, name, description, payload_kind, protection_class, current_version_no, created_by_subject_id)
		VALUES ($1, $2, $3, $4, $5, $6, 1, $7)
		RETURNING project_id, resource_id, name, description, payload_kind, protection_class, current_version_no, created_by_subject_id, created_at, updated_at, scheduled_destroy_at,
		          (SELECT kind FROM auth.subjects WHERE id = secrets.created_by_subject_id)
	`
	secret := model.Secret{PublicID: resourcePublicID}
	if err := tx.QueryRow(ctx, createSecretQuery, params.ProjectID, resourceID, params.Name, params.Description, params.PayloadKind, params.ProtectionClass, params.CreatedBySubjectID).Scan(
		&secret.ProjectID,
		&secret.ResourceID,
		&secret.Name,
		&secret.Description,
		&secret.PayloadKind,
		&secret.ProtectionClass,
		&secret.CurrentVersionNo,
		&secret.CreatedBySubjectID,
		&secret.CreatedAt,
		&secret.UpdatedAt,
		&secret.ScheduledDestroyAt,
		&secret.CreatedBySubjectKind,
	); err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			return model.Secret{}, model.SecretVersion{}, ErrSecretAlreadyExists
		}
		return model.Secret{}, model.SecretVersion{}, err
	}

	const createSecretVersionQuery = `
		INSERT INTO secret_versions (project_id, secret_id, version_no, state, created_by_subject_id)
		VALUES ($1, $2, 1, 'active', $3)
		RETURNING project_id, secret_id, version_no, state, created_by_subject_id, created_at, updated_at, disabled_at
	`
	var version model.SecretVersion
	if err := tx.QueryRow(ctx, createSecretVersionQuery, params.ProjectID, resourceID, params.CreatedBySubjectID).Scan(
		&version.ProjectID,
		&version.SecretID,
		&version.VersionNo,
		&version.State,
		&version.CreatedBySubjectID,
		&version.CreatedAt,
		&version.UpdatedAt,
		&version.DisabledAt,
	); err != nil {
		return model.Secret{}, model.SecretVersion{}, err
	}

	const createSecretMaterialQuery = `
		INSERT INTO secret_version_materials (
			project_id, secret_id, version_no, encryption_key_id,
			crypto_provider, crypto_envelope_version, content_algorithm,
			aad_context, encrypted_message
		)
		VALUES ($1, $2, 1, $3, $4, $5, $6, $7::jsonb, $8)
	`
	if _, err := tx.Exec(ctx, createSecretMaterialQuery,
		params.ProjectID,
		resourceID,
		params.EncryptionKeyID,
		params.CryptoProvider,
		params.CryptoEnvelopeVersion,
		params.ContentAlgorithm,
		string(params.AADContext),
		params.EncryptedMessage,
	); err != nil {
		return model.Secret{}, model.SecretVersion{}, err
	}

	if params.AgentSubjectID != nil {
		if _, err := tx.Exec(ctx, `
			INSERT INTO secret_agent_keys (project_id, secret_id, agent_subject_id)
			VALUES ($1, $2, $3)`,
			params.ProjectID, resourceID, *params.AgentSubjectID,
		); err != nil {
			return model.Secret{}, model.SecretVersion{}, err
		}
	}
	if params.PostInsert != nil {
		if err := params.PostInsert(ctx, tx); err != nil {
			return model.Secret{}, model.SecretVersion{}, err
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return model.Secret{}, model.SecretVersion{}, err
	}
	return secret, version, nil
}

func (p *PsqlDB) ListSecrets(ctx context.Context, projectID uuid.UUID) ([]model.Secret, error) {
	const query = `
		SELECT
			r.public_id,
			s.project_id,
			s.resource_id,
			s.name,
			s.description,
			s.payload_kind,
			s.protection_class,
			s.current_version_no,
			s.created_by_subject_id,
			s.created_at,
			s.updated_at,
			s.scheduled_destroy_at,
			creator.kind
		FROM secrets s
		INNER JOIN resources r ON r.id = s.resource_id
		LEFT JOIN auth.subjects creator ON creator.id = s.created_by_subject_id
		WHERE r.project_id = $1
		  AND r.kind = 'secret'
		ORDER BY s.resource_id DESC
	`
	rows, err := p.pool.Query(ctx, query, projectID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]model.Secret, 0)
	for rows.Next() {
		var row model.Secret
		if err := rows.Scan(
			&row.PublicID,
			&row.ProjectID,
			&row.ResourceID,
			&row.Name,
			&row.Description,
			&row.PayloadKind,
			&row.ProtectionClass,
			&row.CurrentVersionNo,
			&row.CreatedBySubjectID,
			&row.CreatedAt,
			&row.UpdatedAt,
			&row.ScheduledDestroyAt,
			&row.CreatedBySubjectKind,
		); err != nil {
			return nil, err
		}
		out = append(out, row)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return out, nil
}

func (p *PsqlDB) GetSecret(ctx context.Context, projectID uuid.UUID, resourceID uuid.UUID) (model.Secret, error) {
	return p.getSecret(ctx, projectID, "s.resource_id = $2", resourceID)
}

func (p *PsqlDB) GetSecretByPublicID(ctx context.Context, projectID uuid.UUID, resourcePublicID string) (model.Secret, error) {
	return p.getSecret(ctx, projectID, "r.public_id = $2", resourcePublicID)
}

func (p *PsqlDB) getSecret(ctx context.Context, projectID uuid.UUID, predicate string, identifier any) (model.Secret, error) {
	const query = `
		SELECT
			r.public_id,
			s.project_id,
			s.resource_id,
			s.name,
			s.description,
			s.payload_kind,
			s.protection_class,
			s.current_version_no,
			s.created_by_subject_id,
			s.created_at,
			s.updated_at,
			s.scheduled_destroy_at,
			creator.kind,
			rs.runtime_state,
			rs.created_at,
			rs.updated_at,
			dv.password_desired_version,
			dv.password_desired_state,
			dv.created_at,
			dv.updated_at
		FROM secrets s
		INNER JOIN resources r ON r.id = s.resource_id
		LEFT JOIN auth.subjects creator ON creator.id = s.created_by_subject_id
		LEFT JOIN resource_states rs ON rs.resource_id = r.id
		LEFT JOIN LATERAL (
			SELECT v.password_desired_version, v.password_desired_state, v.created_at, v.updated_at
			FROM dbi_verifiers v
			WHERE v.project_id = r.project_id
			  AND v.password_secret_id = s.resource_id
			LIMIT 1
		) dv ON true
		WHERE r.project_id = $1
		  AND %s
		  AND r.kind = 'secret'
	`
	var secret model.Secret
	var runtimeState *string
	var stateCreatedAt *time.Time
	var stateUpdatedAt *time.Time
	var pwdDesVer *int32
	var pwdDesState *string
	var vrfCreated *time.Time
	var vrfUpdated *time.Time
	if err := p.pool.QueryRow(ctx, fmt.Sprintf(query, predicate), projectID, identifier).Scan(
		&secret.PublicID,
		&secret.ProjectID,
		&secret.ResourceID,
		&secret.Name,
		&secret.Description,
		&secret.PayloadKind,
		&secret.ProtectionClass,
		&secret.CurrentVersionNo,
		&secret.CreatedBySubjectID,
		&secret.CreatedAt,
		&secret.UpdatedAt,
		&secret.ScheduledDestroyAt,
		&secret.CreatedBySubjectKind,
		&runtimeState,
		&stateCreatedAt,
		&stateUpdatedAt,
		&pwdDesVer,
		&pwdDesState,
		&vrfCreated,
		&vrfUpdated,
	); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return model.Secret{}, ErrResourceNotFound
		}
		return model.Secret{}, err
	}
	if runtimeState != nil && stateCreatedAt != nil && stateUpdatedAt != nil {
		secret.ResourceState = &model.ResourceState{
			ResourceID:   secret.ResourceID,
			RuntimeState: *runtimeState,
			CreatedAt:    *stateCreatedAt,
			UpdatedAt:    *stateUpdatedAt,
		}
	}
	if pwdDesVer != nil && pwdDesState != nil && vrfCreated != nil && vrfUpdated != nil {
		secret.PasswordVerifier = &model.SecretPasswordVerifierMeta{
			PasswordDesiredVersion: *pwdDesVer,
			PasswordDesiredState:   *pwdDesState,
			CreatedAt:              *vrfCreated,
			UpdatedAt:              *vrfUpdated,
		}
	}
	tags, err := p.ListResourceTags(ctx, projectID, secret.ResourceID)
	if err != nil {
		return model.Secret{}, err
	}
	if len(tags) > 0 {
		secret.Tags = tags
	}
	return secret, nil
}

func (p *PsqlDB) UpdateSecretMeta(ctx context.Context, params UpdateSecretMetaParams) (model.Secret, error) {
	const query = `
		WITH updated_secret AS (
			UPDATE secrets s
			SET description = CASE WHEN $4 THEN $3 ELSE s.description END
			FROM resources r
			WHERE s.resource_id = r.id
			  AND r.project_id = $1
			  AND r.public_id = $2
			  AND r.kind = 'secret'
			RETURNING r.public_id, s.project_id, s.resource_id, s.name, s.description, s.payload_kind, s.protection_class, s.current_version_no, s.created_by_subject_id, s.created_at, s.updated_at, s.scheduled_destroy_at
		)
		SELECT public_id, project_id, resource_id, name, description, payload_kind, protection_class, current_version_no, created_by_subject_id, created_at, updated_at, scheduled_destroy_at,
		       (SELECT kind FROM auth.subjects WHERE id = updated_secret.created_by_subject_id)
		FROM updated_secret
	`
	var secret model.Secret
	if err := p.pool.QueryRow(ctx, query, params.ProjectID, params.ResourcePublicID, params.Description, params.UpdateDescription).Scan(
		&secret.PublicID,
		&secret.ProjectID,
		&secret.ResourceID,
		&secret.Name,
		&secret.Description,
		&secret.PayloadKind,
		&secret.ProtectionClass,
		&secret.CurrentVersionNo,
		&secret.CreatedBySubjectID,
		&secret.CreatedAt,
		&secret.UpdatedAt,
		&secret.ScheduledDestroyAt,
		&secret.CreatedBySubjectKind,
	); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return model.Secret{}, ErrResourceNotFound
		}
		return model.Secret{}, err
	}
	return secret, nil
}

func (p *PsqlDB) ListSecretVersions(ctx context.Context, projectID uuid.UUID, secretPublicID string) ([]model.SecretVersion, error) {
	const query = `
		SELECT sv.project_id, sv.secret_id, sv.version_no, sv.state, sv.created_by_subject_id, sv.created_at, sv.updated_at, sv.disabled_at
		FROM secret_versions sv
		JOIN resources r ON r.id = sv.secret_id AND r.project_id = sv.project_id
		WHERE sv.project_id = $1 AND r.public_id = $2
		ORDER BY version_no DESC
	`
	rows, err := p.pool.Query(ctx, query, projectID, secretPublicID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]model.SecretVersion, 0)
	for rows.Next() {
		var row model.SecretVersion
		if err := rows.Scan(&row.ProjectID, &row.SecretID, &row.VersionNo, &row.State, &row.CreatedBySubjectID, &row.CreatedAt, &row.UpdatedAt, &row.DisabledAt); err != nil {
			return nil, err
		}
		out = append(out, row)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if len(out) == 0 {
		return nil, ErrResourceNotFound
	}
	return out, nil
}

func (p *PsqlDB) GetSecretVersion(ctx context.Context, projectID uuid.UUID, secretPublicID string, versionNo int32) (model.SecretVersion, error) {
	const query = `
		SELECT sv.project_id, sv.secret_id, sv.version_no, sv.state, sv.created_by_subject_id, sv.created_at, sv.updated_at, sv.disabled_at
		FROM secret_versions sv
		JOIN resources r ON r.id = sv.secret_id AND r.project_id = sv.project_id
		WHERE sv.project_id = $1 AND r.public_id = $2 AND version_no = $3
	`
	var row model.SecretVersion
	if err := p.pool.QueryRow(ctx, query, projectID, secretPublicID, versionNo).Scan(
		&row.ProjectID,
		&row.SecretID,
		&row.VersionNo,
		&row.State,
		&row.CreatedBySubjectID,
		&row.CreatedAt,
		&row.UpdatedAt,
		&row.DisabledAt,
	); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return model.SecretVersion{}, ErrResourceNotFound
		}
		return model.SecretVersion{}, err
	}
	return row, nil
}

func (p *PsqlDB) CreateSecretVersion(ctx context.Context, params CreateSecretVersionParams) (model.SecretVersion, error) {
	tx, err := p.pool.Begin(ctx)
	if err != nil {
		return model.SecretVersion{}, err
	}
	defer tx.Rollback(ctx)

	const lockSecretQuery = `
		SELECT current_version_no
		FROM secrets
		WHERE project_id = $1 AND resource_id = $2
		FOR UPDATE
	`
	var currentVersionNo int32
	if err := tx.QueryRow(ctx, lockSecretQuery, params.ProjectID, params.SecretID).Scan(&currentVersionNo); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return model.SecretVersion{}, ErrResourceNotFound
		}
		return model.SecretVersion{}, err
	}

	if currentVersionNo == math.MaxInt32 {
		return model.SecretVersion{}, ErrInvalidSecretVersion
	}
	newVersionNo := currentVersionNo + 1
	if params.VersionNo != newVersionNo {
		return model.SecretVersion{}, ErrInvalidSecretVersion
	}
	const insertVersionQuery = `
		INSERT INTO secret_versions (project_id, secret_id, version_no, state, created_by_subject_id)
		VALUES ($1, $2, $3, 'active', $4)
		RETURNING project_id, secret_id, version_no, state, created_by_subject_id, created_at, updated_at, disabled_at
	`
	var version model.SecretVersion
	if err := tx.QueryRow(ctx, insertVersionQuery, params.ProjectID, params.SecretID, newVersionNo, params.CreatedBySubjectID).Scan(
		&version.ProjectID,
		&version.SecretID,
		&version.VersionNo,
		&version.State,
		&version.CreatedBySubjectID,
		&version.CreatedAt,
		&version.UpdatedAt,
		&version.DisabledAt,
	); err != nil {
		return model.SecretVersion{}, err
	}

	const insertMaterialQuery = `
		INSERT INTO secret_version_materials (
			project_id, secret_id, version_no, encryption_key_id,
			crypto_provider, crypto_envelope_version, content_algorithm,
			aad_context, encrypted_message
		)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9)
	`
	if _, err := tx.Exec(ctx, insertMaterialQuery,
		params.ProjectID,
		params.SecretID,
		newVersionNo,
		params.EncryptionKeyID,
		params.CryptoProvider,
		params.CryptoEnvelopeVersion,
		params.ContentAlgorithm,
		string(params.AADContext),
		params.EncryptedMessage,
	); err != nil {
		return model.SecretVersion{}, err
	}

	const updateSecretQuery = `
		UPDATE secrets
		SET current_version_no = $3
		WHERE project_id = $1 AND resource_id = $2
	`
	if _, err := tx.Exec(ctx, updateSecretQuery, params.ProjectID, params.SecretID, newVersionNo); err != nil {
		return model.SecretVersion{}, err
	}

	if params.PostInsert != nil {
		if err := params.PostInsert(ctx, tx); err != nil {
			return model.SecretVersion{}, err
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return model.SecretVersion{}, err
	}
	return version, nil
}

func (p *PsqlDB) DisableSecretVersion(ctx context.Context, projectID uuid.UUID, secretPublicID string, versionNo int32) (model.SecretVersion, error) {
	tx, err := p.pool.Begin(ctx)
	if err != nil {
		return model.SecretVersion{}, err
	}
	defer tx.Rollback(ctx)

	const lockSecretQuery = `
		SELECT s.resource_id, s.current_version_no
		FROM secrets s
		JOIN resources r ON r.id = s.resource_id AND r.project_id = s.project_id
		WHERE s.project_id = $1 AND r.public_id = $2
		FOR UPDATE OF s
	`
	var secretID uuid.UUID
	var currentVersionNo int32
	if err := tx.QueryRow(ctx, lockSecretQuery, projectID, secretPublicID).Scan(&secretID, &currentVersionNo); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return model.SecretVersion{}, ErrResourceNotFound
		}
		return model.SecretVersion{}, err
	}

	const lockVersionQuery = `
		SELECT state
		FROM secret_versions
		WHERE project_id = $1 AND secret_id = $2 AND version_no = $3
		FOR UPDATE
	`
	var state string
	if err := tx.QueryRow(ctx, lockVersionQuery, projectID, secretID, versionNo).Scan(&state); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return model.SecretVersion{}, ErrResourceNotFound
		}
		return model.SecretVersion{}, err
	}

	switch state {
	case model.SecretVersionStateDisabled:
		return model.SecretVersion{}, ErrSecretVersionAlreadyDisabled
	case model.SecretVersionStateActive:
	default:
		return model.SecretVersion{}, ErrInvalidSecretVersion
	}

	if versionNo == currentVersionNo {
		return model.SecretVersion{}, ErrCannotDisableCurrentSecretVersion
	}

	const verifierQuery = `
		SELECT EXISTS (
			SELECT 1 FROM dbi_verifiers
			WHERE project_id = $1
			  AND password_secret_id = $2
			  AND password_desired_version = $3
		)
	`
	var usedByVerifier bool
	if err := tx.QueryRow(ctx, verifierQuery, projectID, secretID, versionNo).Scan(&usedByVerifier); err != nil {
		return model.SecretVersion{}, err
	}
	if usedByVerifier {
		return model.SecretVersion{}, ErrSecretVersionReferencedByDBVerifier
	}

	const updateQuery = `
		UPDATE secret_versions
		SET state = 'disabled',
		    disabled_at = COALESCE(disabled_at, NOW())
		WHERE project_id = $1 AND secret_id = $2 AND version_no = $3
		  AND state = 'active'
		RETURNING project_id, secret_id, version_no, state, created_by_subject_id, created_at, updated_at, disabled_at
	`
	var row model.SecretVersion
	if err := tx.QueryRow(ctx, updateQuery, projectID, secretID, versionNo).Scan(
		&row.ProjectID,
		&row.SecretID,
		&row.VersionNo,
		&row.State,
		&row.CreatedBySubjectID,
		&row.CreatedAt,
		&row.UpdatedAt,
		&row.DisabledAt,
	); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return model.SecretVersion{}, ErrUnexpectedEmptyReturn
		}
		return model.SecretVersion{}, err
	}

	if err := tx.Commit(ctx); err != nil {
		return model.SecretVersion{}, err
	}
	return row, nil
}

func (p *PsqlDB) GetSecretMaterialForReveal(ctx context.Context, projectID uuid.UUID, secretID uuid.UUID, versionNo int32) (model.Secret, model.SecretVersion, model.SecretMaterial, error) {
	return p.getSecretMaterialForReveal(ctx, projectID, "s.resource_id = $2", secretID, versionNo)
}

func (p *PsqlDB) GetSecretMaterialForRevealByPublicID(ctx context.Context, projectID uuid.UUID, resourcePublicID string, versionNo int32) (model.Secret, model.SecretVersion, model.SecretMaterial, error) {
	return p.getSecretMaterialForReveal(ctx, projectID, "r.public_id = $2", resourcePublicID, versionNo)
}

func (p *PsqlDB) getSecretMaterialForReveal(ctx context.Context, projectID uuid.UUID, predicate string, identifier any, versionNo int32) (model.Secret, model.SecretVersion, model.SecretMaterial, error) {
	const query = `
		SELECT
			r.public_id, s.project_id, s.resource_id, s.name, s.description, s.payload_kind, s.protection_class,
			s.current_version_no, s.created_by_subject_id, s.created_at, s.updated_at, s.scheduled_destroy_at,
			sv.project_id, sv.secret_id, sv.version_no, sv.state, sv.created_by_subject_id, sv.created_at, sv.updated_at, sv.disabled_at,
			svm.project_id, svm.secret_id, svm.version_no, svm.encryption_key_id, svm.crypto_provider,
			svm.crypto_envelope_version, svm.content_algorithm, svm.aad_context, svm.encrypted_message,
			ek.provider, ek.key_ref, ek.algorithm, creator.kind
		FROM secrets s
		INNER JOIN resources r ON r.id = s.resource_id AND r.project_id = s.project_id
		LEFT JOIN auth.subjects creator ON creator.id = s.created_by_subject_id
		INNER JOIN secret_versions sv
			ON sv.project_id = s.project_id
		   AND sv.secret_id = s.resource_id
		INNER JOIN secret_version_materials svm
			ON svm.project_id = sv.project_id
		   AND svm.secret_id = sv.secret_id
		   AND svm.version_no = sv.version_no
		INNER JOIN encryption_keys ek ON ek.id = svm.encryption_key_id AND ek.purpose = 'resource_secret'
		WHERE s.project_id = $1
		  AND %s
		  AND sv.version_no = $3
	`
	var secret model.Secret
	var version model.SecretVersion
	var material model.SecretMaterial
	if err := p.pool.QueryRow(ctx, fmt.Sprintf(query, predicate), projectID, identifier, versionNo).Scan(
		&secret.PublicID, &secret.ProjectID, &secret.ResourceID, &secret.Name, &secret.Description, &secret.PayloadKind, &secret.ProtectionClass,
		&secret.CurrentVersionNo, &secret.CreatedBySubjectID, &secret.CreatedAt, &secret.UpdatedAt, &secret.ScheduledDestroyAt,
		&version.ProjectID, &version.SecretID, &version.VersionNo, &version.State, &version.CreatedBySubjectID, &version.CreatedAt, &version.UpdatedAt, &version.DisabledAt,
		&material.ProjectID, &material.SecretID, &material.VersionNo, &material.EncryptionKeyID, &material.CryptoProvider,
		&material.CryptoEnvelopeVersion, &material.ContentAlgorithm, &material.AADContext, &material.EncryptedMessage,
		&material.EncryptionKeyProvider, &material.EncryptionKeyRef, &material.EncryptionKeyAlgorithm,
		&secret.CreatedBySubjectKind,
	); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return model.Secret{}, model.SecretVersion{}, model.SecretMaterial{}, ErrResourceNotFound
		}
		return model.Secret{}, model.SecretVersion{}, model.SecretMaterial{}, err
	}
	return secret, version, material, nil
}

func (p *PsqlDB) RecordSecretReveal(ctx context.Context, projectID, secretID uuid.UUID) error {
	const query = `
		INSERT INTO resource_usage_records (project_id, resource_id, kind, started_at, finished_at)
		VALUES ($1, $2, 'reveal', now(), now())
	`
	_, err := p.pool.Exec(ctx, query, projectID, secretID)
	return err
}

func (p *PsqlDB) CountSecretRevealsByDay(ctx context.Context, projectID uuid.UUID, from, to time.Time) ([]UsageDay, error) {
	const query = `
		SELECT (started_at AT TIME ZONE 'UTC')::date AS day, count(*)::bigint
		FROM resource_usage_records
		WHERE project_id = $1 AND kind = 'reveal' AND started_at >= $2 AND started_at < $3
		GROUP BY day
		ORDER BY day
	`
	rows, err := p.pool.Query(ctx, query, projectID, from, to.AddDate(0, 0, 1))
	if err != nil {
		return nil, fmt.Errorf("count secret reveals: %w", err)
	}
	days, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (UsageDay, error) {
		var day UsageDay
		err := row.Scan(&day.Day, &day.Count)
		return day, err
	})
	if err != nil {
		return nil, fmt.Errorf("read secret reveals: %w", err)
	}
	return days, nil
}

func (p *PsqlDB) GetActiveEncryptionKey(ctx context.Context, keyRef string) (model.EncryptionKey, error) {
	const query = `
		SELECT id, provider, purpose, key_ref, algorithm, status, created_at, updated_at, rotated_at
		FROM encryption_keys
		WHERE purpose = 'resource_secret'
		  AND provider = 'tink_aead'
		  AND algorithm = 'AES256_GCM'
		  AND key_ref = $1
		  AND status = 'active'
	`
	var key model.EncryptionKey
	if err := p.pool.QueryRow(ctx, query, keyRef).Scan(&key.ID, &key.Provider, &key.Purpose, &key.KeyRef, &key.Algorithm, &key.Status, &key.CreatedAt, &key.UpdatedAt, &key.RotatedAt); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return model.EncryptionKey{}, ErrEncryptionKeyNotFound
		}
		return model.EncryptionKey{}, err
	}
	return key, nil
}

func (p *PsqlDB) IsDatabasePasswordSecret(ctx context.Context, projectID uuid.UUID, secretID uuid.UUID) (bool, error) {
	const query = `
		SELECT EXISTS (
			SELECT 1
			FROM dbi_verifiers
			WHERE project_id = $1
			  AND password_secret_id = $2
			  AND password_desired_state = 'present'
		)
	`
	var exists bool
	if err := p.pool.QueryRow(ctx, query, projectID, secretID).Scan(&exists); err != nil {
		return false, err
	}
	return exists, nil
}

func (p *PsqlDB) IsDatabasePasswordSecretByPublicID(ctx context.Context, projectID uuid.UUID, secretPublicID string) (uuid.UUID, bool, error) {
	const query = `
		SELECT r.id, EXISTS (
			SELECT 1 FROM dbi_verifiers v
			WHERE v.project_id = r.project_id
			  AND v.password_secret_id = r.id
			  AND v.password_desired_state = 'present'
		)
		FROM resources r
		WHERE r.project_id = $1 AND r.public_id = $2 AND r.kind = 'secret'
	`
	var secretID uuid.UUID
	var exists bool
	if err := p.pool.QueryRow(ctx, query, projectID, secretPublicID).Scan(&secretID, &exists); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return uuid.Nil, false, nil
		}
		return uuid.Nil, false, err
	}
	return secretID, exists, nil
}

func (p *PsqlDB) SetDatabasePasswordSecretVerifier(ctx context.Context, projectID uuid.UUID, secretID uuid.UUID, versionNo int32, passwordVerifier string) (model.DBInstanceVerifier, error) {
	const q = `
		UPDATE dbi_verifiers
		SET password_verifier = $4,
		    password_desired_version = $3
		WHERE project_id = $1
		  AND password_secret_id = $2
		  AND password_desired_state = 'present'
		RETURNING project_id, dbi_id, password_secret_id, password_verifier, password_desired_version, password_desired_state
	`
	var v model.DBInstanceVerifier
	err := p.pool.QueryRow(ctx, q, projectID, secretID, versionNo, passwordVerifier).Scan(
		&v.ProjectID,
		&v.DBInstanceID,
		&v.PasswordSecretID,
		&v.PasswordVerifier,
		&v.PasswordDesiredVersion,
		&v.PasswordDesiredState,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return model.DBInstanceVerifier{}, ErrDBPasswordVerifierNotUpdated
		}
		return model.DBInstanceVerifier{}, err
	}
	return v, nil
}

func (p *PsqlDB) GetDatabasePasswordSecretMaterial(ctx context.Context, projectID uuid.UUID, dbPublicID string) (model.DBInstance, model.Secret, model.SecretVersion, model.SecretMaterial, error) {
	dbRow, secret, err := p.GetDatabaseConnParams(ctx, projectID, dbPublicID)
	if err != nil {
		return model.DBInstance{}, model.Secret{}, model.SecretVersion{}, model.SecretMaterial{}, err
	}

	const query = `
		SELECT password_desired_version
		FROM dbi_verifiers
		WHERE project_id = $1
		  AND dbi_id = $2
		  AND password_secret_id = $3
		  AND password_desired_state = 'present'
	`
	var desiredVersion int32
	if err := p.pool.QueryRow(ctx, query, projectID, dbRow.ResourceID, secret.ResourceID).Scan(&desiredVersion); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return model.DBInstance{}, model.Secret{}, model.SecretVersion{}, model.SecretMaterial{}, ErrResourceNotFound
		}
		return model.DBInstance{}, model.Secret{}, model.SecretVersion{}, model.SecretMaterial{}, err
	}

	secretWithMeta, version, material, err := p.GetSecretMaterialForReveal(ctx, projectID, secret.ResourceID, desiredVersion)
	if err != nil {
		return model.DBInstance{}, model.Secret{}, model.SecretVersion{}, model.SecretMaterial{}, err
	}
	return dbRow, secretWithMeta, version, material, nil
}

func (p *PsqlDB) DeleteSecret(ctx context.Context, projectID uuid.UUID, resourcePublicID string) error {
	resourceID, usedByDatabase, err := p.IsDatabasePasswordSecretByPublicID(ctx, projectID, resourcePublicID)
	if err != nil {
		return err
	}
	if resourceID == uuid.Nil {
		return ErrResourceNotFound
	}
	if usedByDatabase {
		return ErrResourceInUse
	}

	tx, err := p.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	const deleteSecretQuery = `
		DELETE FROM secrets s
		USING resources r
		WHERE s.resource_id = r.id
		  AND r.project_id = $1
		  AND r.id = $2
		  AND r.kind = 'secret'
		RETURNING s.resource_id
	`
	var deletedResourceID uuid.UUID
	if err := tx.QueryRow(ctx, deleteSecretQuery, projectID, resourceID).Scan(&deletedResourceID); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrResourceNotFound
		}
		return err
	}

	const deleteResourceQuery = `
		DELETE FROM resources
		WHERE project_id = $1
		  AND id = $2
		  AND kind = 'secret'
	`
	cmd, err := tx.Exec(ctx, deleteResourceQuery, projectID, deletedResourceID)
	if err != nil {
		return err
	}
	if cmd.RowsAffected() == 0 {
		return ErrResourceNotFound
	}

	if err := tx.Commit(ctx); err != nil {
		return err
	}
	return nil
}

func (p *PsqlDB) ListProjectTags(ctx context.Context, projectID uuid.UUID) ([]model.Tag, error) {
	const query = `
		SELECT id, project_id, tag_key, tag_value, color, is_system, is_readonly
		FROM tags
		WHERE project_id = $1
		ORDER BY tag_key, tag_value, id
	`
	rows, err := p.pool.Query(ctx, query, projectID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]model.Tag, 0)
	for rows.Next() {
		var row model.Tag
		if err := rows.Scan(&row.ID, &row.ProjectID, &row.TagKey, &row.TagValue, &row.Color, &row.IsSystem, &row.IsReadonly); err != nil {
			return nil, err
		}
		out = append(out, row)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return out, nil
}

func (p *PsqlDB) ListResourceTags(ctx context.Context, projectID uuid.UUID, resourceID uuid.UUID) ([]model.Tag, error) {
	const query = `
		SELECT t.id, t.project_id, t.tag_key, t.tag_value, t.color, t.is_system, t.is_readonly
		FROM tags t
		INNER JOIN resource_tags rt ON rt.tag_id = t.id AND rt.project_id = t.project_id
		WHERE rt.project_id = $1
		  AND rt.resource_id = $2
		ORDER BY t.tag_key, t.tag_value
	`
	rows, err := p.pool.Query(ctx, query, projectID, resourceID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]model.Tag, 0)
	for rows.Next() {
		var row model.Tag
		if err := rows.Scan(&row.ID, &row.ProjectID, &row.TagKey, &row.TagValue, &row.Color, &row.IsSystem, &row.IsReadonly); err != nil {
			return nil, err
		}
		out = append(out, row)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return out, nil
}

func (p *PsqlDB) ListResourceTagsByPublicID(ctx context.Context, projectID uuid.UUID, resourcePublicID string) (uuid.UUID, []model.Tag, error) {
	const query = `
		SELECT r.id, t.id, COALESCE(t.tag_key, ''), COALESCE(t.tag_value, ''),
		       t.color, COALESCE(t.is_system, false), COALESCE(t.is_readonly, false)
		FROM resources r
		LEFT JOIN resource_tags rt ON rt.resource_id = r.id AND rt.project_id = r.project_id
		LEFT JOIN tags t ON t.id = rt.tag_id AND t.project_id = rt.project_id
		WHERE r.project_id = $1 AND r.public_id = $2
		ORDER BY t.tag_key, t.tag_value
	`
	rows, err := p.pool.Query(ctx, query, projectID, resourcePublicID)
	if err != nil {
		return uuid.Nil, nil, err
	}
	defer rows.Close()
	var resourceID uuid.UUID
	out := make([]model.Tag, 0)
	for rows.Next() {
		var tagID *int64
		row := model.Tag{ProjectID: projectID}
		if err := rows.Scan(&resourceID, &tagID, &row.TagKey, &row.TagValue, &row.Color, &row.IsSystem, &row.IsReadonly); err != nil {
			return uuid.Nil, nil, err
		}
		if tagID != nil {
			row.ID = *tagID
			out = append(out, row)
		}
	}
	if err := rows.Err(); err != nil {
		return uuid.Nil, nil, err
	}
	if resourceID == uuid.Nil {
		return uuid.Nil, nil, ErrResourceNotFound
	}
	return resourceID, out, nil
}

func (p *PsqlDB) AttachResourceTag(
	ctx context.Context,
	projectID uuid.UUID,
	resourcePublicID string,
	tagKey string,
	tagValue string,
	color *string,
	updateExisting bool,
) (model.Tag, error) {
	tx, err := p.pool.Begin(ctx)
	if err != nil {
		return model.Tag{}, err
	}
	defer tx.Rollback(ctx)

	const resolveResourceQuery = `
		SELECT id
		FROM resources
		WHERE project_id = $1 AND public_id = $2
	`
	var resolvedResource uuid.UUID
	if err := tx.QueryRow(ctx, resolveResourceQuery, projectID, resourcePublicID).Scan(&resolvedResource); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return model.Tag{}, ErrResourceNotFound
		}
		return model.Tag{}, err
	}

	upsertTagQuery := `
		INSERT INTO tags (project_id, tag_key, tag_value, color)
		VALUES ($1, $2, $3, $4)
		ON CONFLICT (project_id, tag_key, tag_value)
		DO UPDATE SET color = COALESCE(EXCLUDED.color, tags.color)
		RETURNING id, project_id, tag_key, tag_value, color, is_system, is_readonly
	`
	if !updateExisting {
		upsertTagQuery = `
			INSERT INTO tags (project_id, tag_key, tag_value, color)
			VALUES ($1, $2, $3, $4)
			ON CONFLICT (project_id, tag_key, tag_value) DO NOTHING
			RETURNING id, project_id, tag_key, tag_value, color, is_system, is_readonly
		`
	}
	var tag model.Tag
	if err := tx.QueryRow(ctx, upsertTagQuery, projectID, tagKey, tagValue, color).Scan(
		&tag.ID,
		&tag.ProjectID,
		&tag.TagKey,
		&tag.TagValue,
		&tag.Color,
		&tag.IsSystem,
		&tag.IsReadonly,
	); err != nil {
		if !updateExisting && errors.Is(err, pgx.ErrNoRows) {
			err = tx.QueryRow(ctx, `
				SELECT id, project_id, tag_key, tag_value, color, is_system, is_readonly
				FROM tags WHERE project_id = $1 AND tag_key = $2 AND tag_value = $3
			`, projectID, tagKey, tagValue).Scan(
				&tag.ID, &tag.ProjectID, &tag.TagKey, &tag.TagValue, &tag.Color, &tag.IsSystem, &tag.IsReadonly,
			)
		}
		if err != nil {
			return model.Tag{}, err
		}
	}
	if tag.IsSystem || tag.IsReadonly {
		return model.Tag{}, ErrResourceTagImmutable
	}

	const attachQuery = `
		INSERT INTO resource_tags (project_id, resource_id, tag_id)
		VALUES ($1, $2, $3)
		ON CONFLICT (project_id, resource_id, tag_id) DO NOTHING
	`
	if _, err := tx.Exec(ctx, attachQuery, projectID, resolvedResource, tag.ID); err != nil {
		return model.Tag{}, err
	}

	if err := tx.Commit(ctx); err != nil {
		return model.Tag{}, err
	}
	return tag, nil
}

func (p *PsqlDB) DetachResourceTag(ctx context.Context, projectID uuid.UUID, resourcePublicID string, tagID int64) error {
	const query = `
		DELETE FROM resource_tags rt
		USING tags t, resources r
		WHERE t.project_id = rt.project_id
		  AND t.id = rt.tag_id
		  AND rt.project_id = $1
		  AND r.project_id = rt.project_id
		  AND r.id = rt.resource_id
		  AND r.public_id = $2
		  AND rt.tag_id = $3
		  AND t.is_system = false
		  AND t.is_readonly = false
	`
	cmd, err := p.pool.Exec(ctx, query, projectID, resourcePublicID, tagID)
	if err != nil {
		return err
	}
	if cmd.RowsAffected() == 0 {
		return ErrResourceTagNotFound
	}
	return nil
}

func (p *PsqlDB) PgxPool() *pgxpool.Pool {
	return p.pool
}
