# CRGP — Cloud Resource Governance Platform

CRGP is a centralized cloud resource governance platform designed to help organizations manage, monitor, and track cloud infrastructure, resource allocation, and associated costs through a unified interface.

The platform combines cloud resource inventory, project management, cost visibility, and role-based access control to support efficient cloud operations and infrastructure governance.

## 🚀 Live Demo

[**Access CRGP Live Demo**](https://crgp-fe-puce.vercel.app/login)

The public demo is designed to showcase the platform's functionality in a safe, read-only environment.

| Credential | Value |
|---|---|
| Email | `demo@crgp.com` |
| Password | To be provided upon demo release |

No registration is required.

### Demo Environment

The public demo uses a simulated enterprise environment containing:

- 7 business projects
- 8 AWS accounts
- 8 organizational users
- 55 cloud resource records
- Simulated resource tags and historical cloud cost data
- Project budgets and cost utilization scenarios
- Project memberships and role assignments

### Demo Restrictions

The public demo provides read-only administrative access for exploring the platform.

- Creating, modifying, and deleting records are disabled.
- User registration and password changes are disabled.
- AWS account verification and resource synchronization are disabled.
- No live AWS credentials or cloud infrastructure are connected to the demo environment.

**Disclaimer:** All organizations, users, AWS accounts, infrastructure resources, and cost information displayed in the public demo are fictional or simulated. They do not represent actual production infrastructure or confidential organizational information.

## ✨ Key Features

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

Support AWS resource discovery and synchronization through AWS SDK, AWS Config, and AWS Resource Groups Tagging API in non-demo environments.

### Centralized Dashboard

Provide an overview of cloud accounts, infrastructure resources, project status, and cloud expenditure.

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
                  │         │
                  ▼         ▼
             PostgreSQL   AWS Services
               Prisma     (Non-demo only)
```

The application follows a separated frontend and backend architecture, enabling independent deployment, maintainability, and separation of responsibilities.

## 🔄 Development & Deployment

The project uses separate environments for development, testing, and production releases.

| Environment | Git Branch | Frontend | Backend |
|---|---|---|---|
| Feature Development | `feat/*` | Vercel Preview | Local Development |
| Staging | `dev` | Vercel Preview | Railway Staging |
| Production | `main` | Vercel Production | Railway Production |

Staging and Production use separate database instances and environment configurations.

The project incorporates:

- Git-based deployment workflows
- Environment-specific configuration
- Automated backend unit testing
- Build and TypeScript validation
- Database seed and verification scripts
- Dry-run and explicit confirmation mechanisms for database operations
- Backend-enforced public demo restrictions

## 🎯 Project Objectives

CRGP aims to simplify cloud infrastructure governance by bringing resource inventory, account management, cost visibility, project organization, and access control into a single platform.

The project demonstrates practical implementation of:

- Full-stack software development
- RESTful API design
- Relational database design
- Authentication and authorization
- Cloud service integration
- Cloud resource and cost management
- Software testing and deployment
- Environment isolation and operational safety

## 📖 Open Source & License

This project is intended to be available under the MIT License for personal, educational, and commercial use.

Subject to the MIT License terms, users are welcome to:

- Download and use the source code.
- Modify and customize the platform.
- Integrate it into other applications.
- Use it for internal organizational or commercial purposes.
- Distribute original or modified versions.

The software is provided "as is", without warranty of any kind. The original copyright and license notice must be retained in accordance with the MIT License.

## 👩‍💻 Author

**Pongnapa Pirukjunyakul**

Independent Full-stack Developer

Developed as an independent software engineering project combining full-stack development, cloud engineering, infrastructure management, and cloud resource governance.
