# CRGP — Cloud Resource Governance Platform

CRGP is a centralized cloud resource governance platform designed to help organizations manage, monitor, and track cloud infrastructure, resource allocation, and associated costs through a unified interface.

The platform combines cloud resource inventory, project management, cost visibility, and role-based access control to support efficient cloud operations and infrastructure governance.

## 🚀 Live Demo

[**Access CRGP Live Demo**](https://crgp-fe-puce.vercel.app/login)

Explore the platform using the following public demo credentials:

| Credential | Value |
|---|---|
| Email | `demo@crgp.com` |
| Password | `123456789101112` |
| Access | Read-only Administrator |

**No registration is required.**

### Demo Environment

The public demo uses a simulated enterprise environment containing:

- 7 business projects
- 8 AWS accounts
- 8 organizational users
- 55 cloud resource records
- 334 resource tags
- Historical cloud cost data
- Project budgets and cost utilization scenarios
- Project memberships and role assignments

### Demo Restrictions

The public demo provides read-only administrative access for exploring the platform.

- Creating, modifying, and deleting records are disabled.
- User registration and password changes are disabled.
- AWS account verification and resource synchronization are disabled.
- Read-only restrictions are enforced at the backend API level.
- No live AWS credentials or cloud infrastructure are connected to the demo environment.

**Disclaimer:** All organizations, users, AWS accounts, infrastructure resources, and cost information displayed in the public demo are fictional or simulated. They do not represent actual production infrastructure or confidential organizational information.

## ✨ Key Features

### Centralized Dashboard

Provide an overview of cloud accounts, infrastructure resources, project status, and cloud expenditure.

### Cloud Account Management

Organize AWS accounts and associate them with business projects through a centralized management interface.

### Resource Inventory & Categorization

Discover, organize, filter, and categorize cloud infrastructure resources by resource type, account, project, and associated tags.

### Cloud Cost Tracking

Monitor cloud expenditure, historical cost trends, project budgets, budget utilization, and over-budget conditions.

### Project Management

Manage business projects, associated cloud accounts, infrastructure resources, project members, and budget allocations.

### Role-Based Access Control (RBAC)

Control access to platform functionality and organizational resources through user roles and permissions.

### AWS Integration

Support AWS resource discovery and synchronization through AWS SDK, AWS Config, AWS STS, and AWS Resource Groups Tagging API in non-demo environments.

## 🛠️ Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | Next.js, React, TypeScript |
| UI & Styling | Tailwind CSS, shadcn/ui |
| Backend | NestJS, Node.js, TypeScript |
| Database | PostgreSQL |
| ORM | Prisma |
| Authentication | NextAuth.js, JWT |
| Authorization | Role-Based Access Control (RBAC) |
| Cloud Integration | AWS SDK, AWS Config, AWS STS, Resource Groups Tagging API |
| API | REST API |
| Testing | Jest |
| Version Control | Git, GitHub |
| Frontend Deployment | Vercel |
| Backend & Database Deployment | Railway |

## 🏗️ System Architecture

```text
                 Client Browser
                       │
                       ▼
              Next.js Frontend
                   (Vercel)
                       │
                    REST API
                       │
                       ▼
               NestJS Backend
                   (Railway)
