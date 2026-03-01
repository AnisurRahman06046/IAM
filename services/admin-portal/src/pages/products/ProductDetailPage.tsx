import React, { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  Typography,
  Tabs,
  Descriptions,
  Tag,
  Button,
  Spin,
  message,
  Popconfirm,
  Space,
  Table,
  Input,
  InputNumber,
  Modal,
  Form,
  Select,
  Checkbox,
} from "antd";
import { PlusOutlined, SyncOutlined, DeleteOutlined } from "@ant-design/icons";
import {
  productsApi,
  type Product,
  type ClientRole,
  type Tenant,
  type ProductServiceDef,
  type RouteRule,
} from "../../api/products";

const { Title, Text } = Typography;

export function ProductDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [product, setProduct] = useState<Product | null>(null);
  const [roles, setRoles] = useState<ClientRole[]>([]);
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [routeConfig, setRouteConfig] = useState<Record<string, unknown> | null>(null);
  const [services, setServices] = useState<ProductServiceDef[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchProduct = () => {
    if (!id) return;
    setLoading(true);
    Promise.all([
      productsApi.get(id),
      productsApi.getRoles(id).catch(() => []),
      productsApi.getTenants(id).catch(() => []),
      productsApi.getRoute(id).catch(() => null),
      productsApi.getServices(id).catch(() => []),
    ])
      .then(([p, r, t, route, svcs]) => {
        setProduct(p);
        setRoles(r);
        setTenants(t);
        setRouteConfig(route);
        setServices(svcs);
      })
      .catch((err) => message.error(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(fetchProduct, [id]);

  if (loading || !product) {
    return <Spin size="large" style={{ display: "block", marginTop: 120 }} />;
  }

  return (
    <>
      <Space style={{ marginBottom: 16 }}>
        <Button onClick={() => navigate("/products")}>Back</Button>
        <Title level={4} style={{ margin: 0 }}>
          {product.name}
        </Title>
        <Tag color={product.status === "active" ? "green" : "default"}>
          {product.status}
        </Tag>
      </Space>

      <Tabs
        items={[
          {
            key: "overview",
            label: "Overview",
            children: (
              <OverviewTab product={product} onDeactivate={fetchProduct} />
            ),
          },
          {
            key: "services",
            label: `Services (${services.length})`,
            children: (
              <ServicesTab
                productId={product.id}
                services={services}
                roles={roles}
                onRefresh={fetchProduct}
              />
            ),
          },
          {
            key: "roles",
            label: "Roles",
            children: (
              <RolesTab
                productId={product.id}
                roles={roles}
                onRefresh={fetchProduct}
              />
            ),
          },
          {
            key: "route",
            label: "Route Config",
            children: (
              <RouteTab
                productId={product.id}
                config={routeConfig}
                hasRoute={!!product.apisixRouteId}
                services={services}
                onRefresh={fetchProduct}
              />
            ),
          },
          {
            key: "tenants",
            label: `Tenants (${tenants.length})`,
            children: <TenantsTab tenants={tenants} />,
          },
        ]}
      />
    </>
  );
}

// ─── Overview Tab ─────────────────────────────────────────

function OverviewTab({
  product,
  onDeactivate,
}: {
  product: Product;
  onDeactivate: () => void;
}) {
  const handleDeactivate = async () => {
    try {
      await productsApi.deactivate(product.id);
      message.success("Product deactivated");
      onDeactivate();
    } catch (err: unknown) {
      message.error((err as Error).message);
    }
  };

  return (
    <>
      <Descriptions bordered column={2}>
        <Descriptions.Item label="Name">{product.name}</Descriptions.Item>
        <Descriptions.Item label="Slug">{product.slug}</Descriptions.Item>
        <Descriptions.Item label="Description">
          {product.description || "-"}
        </Descriptions.Item>
        <Descriptions.Item label="Status">
          <Tag color={product.status === "active" ? "green" : "default"}>
            {product.status}
          </Tag>
        </Descriptions.Item>
        <Descriptions.Item label="Frontend URL">
          {product.frontendUrl || "-"}
        </Descriptions.Item>
        <Descriptions.Item label="Backend">
          {product.backendUrl && product.backendPort
            ? `${product.backendUrl}:${product.backendPort}`
            : "-"}
        </Descriptions.Item>
        <Descriptions.Item label="KC Public Client">
          {product.kcPublicClientId || "-"}
        </Descriptions.Item>
        <Descriptions.Item label="KC Backend Client">
          {product.kcBackendClientId || "-"}
        </Descriptions.Item>
        <Descriptions.Item label="APISIX Route">
          {product.apisixRouteId || "-"}
        </Descriptions.Item>
        <Descriptions.Item label="Services">
          {product.servicesCount || 0}
        </Descriptions.Item>
        <Descriptions.Item label="Created">
          {new Date(product.createdAt).toLocaleString()}
        </Descriptions.Item>
      </Descriptions>
      {product.status === "active" && (
        <Popconfirm
          title="Deactivate this product?"
          onConfirm={handleDeactivate}
        >
          <Button danger style={{ marginTop: 16 }}>
            Deactivate Product
          </Button>
        </Popconfirm>
      )}
    </>
  );
}

// ─── Services Tab ────────────────────────────────────────

function ServicesTab({
  productId,
  services,
  roles,
  onRefresh,
}: {
  productId: string;
  services: ProductServiceDef[];
  roles: ClientRole[];
  onRefresh: () => void;
}) {
  const [showAddService, setShowAddService] = useState(false);
  const [expandedService, setExpandedService] = useState<string | null>(null);
  const [serviceDetail, setServiceDetail] = useState<ProductServiceDef | null>(null);
  const [showAddRule, setShowAddRule] = useState(false);
  const [serviceForm] = Form.useForm();
  const [ruleForm] = Form.useForm();

  const permissionsList = roles.filter((r) => !r.composite);

  const handleAddService = async (values: any) => {
    try {
      const basePath = values.basePath.startsWith("/") ? values.basePath : `/${values.basePath}`;
      await productsApi.addService(productId, { ...values, basePath });
      message.success(`Service "${values.name}" added`);
      setShowAddService(false);
      serviceForm.resetFields();
      onRefresh();
    } catch (err: unknown) {
      message.error((err as Error).message);
    }
  };

  const handleDeleteService = async (serviceId: string) => {
    try {
      await productsApi.deleteService(productId, serviceId);
      message.success("Service removed");
      if (expandedService === serviceId) {
        setExpandedService(null);
        setServiceDetail(null);
      }
      onRefresh();
    } catch (err: unknown) {
      message.error((err as Error).message);
    }
  };

  const handleSyncRoute = async (serviceId: string) => {
    try {
      await productsApi.syncServiceRoute(productId, serviceId);
      message.success("Route synced");
    } catch (err: unknown) {
      message.error((err as Error).message);
    }
  };

  const loadServiceDetail = async (serviceId: string) => {
    if (expandedService === serviceId) {
      setExpandedService(null);
      setServiceDetail(null);
      return;
    }
    try {
      const detail = await productsApi.getServiceDetail(productId, serviceId);
      setServiceDetail(detail);
      setExpandedService(serviceId);
    } catch (err: unknown) {
      message.error((err as Error).message);
    }
  };

  const handleAddRule = async (values: any) => {
    if (!expandedService) return;
    try {
      await productsApi.addRule(productId, expandedService, {
        ...values,
        httpMethods: values.httpMethods,
        sortOrder: values.sortOrder ?? 0,
      });
      message.success("Rule added");
      setShowAddRule(false);
      ruleForm.resetFields();
      // Reload service detail
      const detail = await productsApi.getServiceDetail(productId, expandedService);
      setServiceDetail(detail);
      onRefresh();
    } catch (err: unknown) {
      message.error((err as Error).message);
    }
  };

  const handleDeleteRule = async (serviceId: string, ruleId: string) => {
    try {
      await productsApi.deleteRule(productId, serviceId, ruleId);
      message.success("Rule deleted");
      const detail = await productsApi.getServiceDetail(productId, serviceId);
      setServiceDetail(detail);
      onRefresh();
    } catch (err: unknown) {
      message.error((err as Error).message);
    }
  };

  const serviceColumns = [
    {
      title: "Name",
      dataIndex: "name",
      key: "name",
      render: (v: string, record: ProductServiceDef) => (
        <a onClick={() => loadServiceDetail(record.id)}>{v}</a>
      ),
    },
    { title: "Slug", dataIndex: "slug", key: "slug", render: (v: string) => <Text code>{v}</Text> },
    {
      title: "Endpoint",
      key: "endpoint",
      render: (_: unknown, record: ProductServiceDef) => `${record.host}:${record.port}${record.basePath}`,
    },
    { title: "Rules", dataIndex: "ruleCount", key: "ruleCount", render: (v: number) => v ?? 0 },
    {
      title: "Status",
      dataIndex: "status",
      key: "status",
      render: (s: string) => <Tag color={s === "active" ? "green" : "default"}>{s}</Tag>,
    },
    {
      title: "Actions",
      key: "actions",
      width: 180,
      render: (_: unknown, record: ProductServiceDef) => (
        <Space>
          <Button size="small" icon={<SyncOutlined />} onClick={() => handleSyncRoute(record.id)}>Sync</Button>
          <Popconfirm title={`Delete service "${record.name}"?`} onConfirm={() => handleDeleteService(record.id)}>
            <Button size="small" danger>Delete</Button>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  const ruleColumns = [
    { title: "Pattern", dataIndex: "pathPattern", key: "pathPattern", render: (v: string) => <Text code>{v}</Text> },
    {
      title: "Methods",
      dataIndex: "httpMethods",
      key: "httpMethods",
      render: (methods: string[]) => methods.map((m) => <Tag key={m} color="blue">{m}</Tag>),
    },
    {
      title: "Required Roles",
      dataIndex: "requiredRoles",
      key: "requiredRoles",
      render: (r: string[]) => r.map((name) => <Tag key={name} color="orange">{name}</Tag>),
    },
    {
      title: "Match",
      dataIndex: "matchType",
      key: "matchType",
      render: (v: string) => <Tag>{v.toUpperCase()}</Tag>,
    },
    { title: "Order", dataIndex: "sortOrder", key: "sortOrder" },
    { title: "Description", dataIndex: "description", key: "description", render: (v: string) => v || "-" },
    {
      title: "Actions",
      key: "actions",
      width: 80,
      render: (_: unknown, record: RouteRule) => (
        <Popconfirm title="Delete this rule?" onConfirm={() => handleDeleteRule(record.serviceId, record.id)}>
          <Button size="small" danger icon={<DeleteOutlined />} />
        </Popconfirm>
      ),
    },
  ];

  return (
    <>
      <Space style={{ marginBottom: 16 }}>
        <Button type="primary" icon={<PlusOutlined />} onClick={() => setShowAddService(true)}>
          Add Service
        </Button>
      </Space>

      {services.length === 0 ? (
        <Text type="secondary">
          No microservices configured. This product uses single-backend routing.
          Add a service to enable multi-service routing with gateway-level RBAC.
        </Text>
      ) : (
        <Table
          dataSource={services}
          columns={serviceColumns}
          rowKey="id"
          pagination={false}
          size="small"
        />
      )}

      {/* Expanded service detail with rules */}
      {expandedService && serviceDetail && (
        <div style={{
          marginTop: 24,
          background: "#fafafa",
          borderRadius: 8,
          padding: 16,
          border: "1px solid #e5e7eb",
        }}>
          <Space style={{ marginBottom: 12 }}>
            <Title level={5} style={{ margin: 0 }}>
              RBAC Rules for "{serviceDetail.name}"
            </Title>
            <Button icon={<PlusOutlined />} onClick={() => setShowAddRule(true)}>
              Add Rule
            </Button>
          </Space>

          {serviceDetail.rules && serviceDetail.rules.length > 0 ? (
            <Table
              dataSource={serviceDetail.rules}
              columns={ruleColumns}
              rowKey="id"
              pagination={false}
              size="small"
            />
          ) : (
            <Text type="secondary">
              No RBAC rules configured. All authenticated requests will pass through (open service).
              Add rules to enable default-deny RBAC.
            </Text>
          )}
        </div>
      )}

      {/* Add Service Modal */}
      <Modal
        title="Add Microservice"
        open={showAddService}
        onCancel={() => setShowAddService(false)}
        onOk={() => serviceForm.submit()}
      >
        <Form form={serviceForm} layout="vertical" onFinish={handleAddService}>
          <Form.Item name="name" label="Service Name" rules={[{ required: true }]}>
            <Input placeholder="e.g. Visa Management" />
          </Form.Item>
          <Form.Item
            name="slug" label="Slug"
            rules={[
              { required: true },
              { pattern: /^[a-z0-9]+(-[a-z0-9]+)*$/, message: "Lowercase alphanumeric with dashes" },
            ]}
          >
            <Input placeholder="e.g. visa-mgmt" />
          </Form.Item>
          <Form.Item name="description" label="Description">
            <Input placeholder="Optional description" />
          </Form.Item>
          <Form.Item name="host" label="Host" rules={[{ required: true }]} initialValue="localhost">
            <Input placeholder="e.g. localhost" />
          </Form.Item>
          <Form.Item name="port" label="Port" rules={[{ required: true }]}>
            <InputNumber placeholder="e.g. 4001" min={1} max={65535} style={{ width: "100%" }} />
          </Form.Item>
          <Form.Item
            name="basePath" label="Base Path"
            rules={[
              { required: true },
              { pattern: /^\/[a-z0-9\-_/]*$/, message: "Must start with / and contain only lowercase alphanumerics, dashes, underscores" },
            ]}
          >
            <Input placeholder="e.g. /applications" />
          </Form.Item>
        </Form>
      </Modal>

      {/* Add Rule Modal */}
      <Modal
        title="Add RBAC Rule"
        open={showAddRule}
        onCancel={() => setShowAddRule(false)}
        onOk={() => ruleForm.submit()}
        width={600}
      >
        <Form form={ruleForm} layout="vertical" onFinish={handleAddRule} initialValues={{ matchType: "any", sortOrder: 0 }}>
          <Form.Item
            name="pathPattern" label="Path Pattern"
            rules={[{ required: true }]}
            extra="Use * for single segment, ** for any depth. e.g. /, /*, /*/approve"
          >
            <Input placeholder="e.g. / or /* or /*/approve" />
          </Form.Item>
          <Form.Item name="httpMethods" label="HTTP Methods" rules={[{ required: true }]}>
            <Checkbox.Group options={["GET", "POST", "PUT", "DELETE", "PATCH"]} />
          </Form.Item>
          <Form.Item name="requiredRoles" label="Required Roles" rules={[{ required: true }]}>
            <Select
              mode="multiple"
              placeholder="Select roles that grant access"
              options={[
                ...permissionsList.map((p) => ({ label: p.name, value: p.name })),
                ...roles.filter((r) => r.composite).map((r) => ({ label: `${r.name} (role)`, value: r.name })),
              ]}
            />
          </Form.Item>
          <Form.Item name="matchType" label="Match Type">
            <Select options={[
              { label: "ANY (user needs at least one role)", value: "any" },
              { label: "ALL (user needs every role)", value: "all" },
            ]} />
          </Form.Item>
          <Form.Item name="description" label="Description">
            <Input placeholder="Optional description" />
          </Form.Item>
          <Form.Item name="sortOrder" label="Sort Order (lower = higher priority)">
            <InputNumber min={0} style={{ width: "100%" }} />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}

// ─── Roles Tab ────────────────────────────────────────────

function RolesTab({
  productId,
  roles,
  onRefresh,
}: {
  productId: string;
  roles: ClientRole[];
  onRefresh: () => void;
}) {
  const [showCreate, setShowCreate] = useState(false);
  const [createType, setCreateType] = useState<"permission" | "role">("permission");
  const [showComposites, setShowComposites] = useState<string | null>(null);
  const [composites, setComposites] = useState<ClientRole[]>([]);
  const [form] = Form.useForm();
  const [compositeForm] = Form.useForm();

  const permissionsList = roles.filter((r) => !r.composite);
  const rolesList = roles.filter((r) => r.composite);

  const handleCreate = async (values: { name: string; description?: string }) => {
    try {
      await productsApi.createRole(productId, {
        ...values,
        composite: createType === "role",
      });
      message.success(`${createType === "role" ? "Role" : "Permission"} "${values.name}" created`);
      setShowCreate(false);
      form.resetFields();
      onRefresh();
    } catch (err: unknown) {
      message.error((err as Error).message);
    }
  };

  const handleDelete = async (roleName: string) => {
    try {
      await productsApi.deleteRole(productId, roleName);
      message.success(`"${roleName}" deleted`);
      onRefresh();
    } catch (err: unknown) {
      message.error((err as Error).message);
    }
  };

  const openComposites = async (roleName: string) => {
    setShowComposites(roleName);
    try {
      const c = await productsApi.getComposites(productId, roleName);
      setComposites(c);
    } catch {
      setComposites([]);
    }
  };

  const handleAddComposites = async (values: { roleNames: string[] }) => {
    if (!showComposites) return;
    try {
      await productsApi.addComposites(productId, showComposites, values.roleNames);
      message.success("Permissions added to role");
      compositeForm.resetFields();
      openComposites(showComposites);
      onRefresh();
    } catch (err: unknown) {
      message.error((err as Error).message);
    }
  };

  const permColumns = [
    { title: "Permission", dataIndex: "name", key: "name", render: (v: string) => <Tag color="green">{v}</Tag> },
    { title: "Description", dataIndex: "description", key: "description", render: (v: string) => v || "-" },
    {
      title: "Actions",
      key: "actions",
      width: 100,
      render: (_: unknown, record: ClientRole) => (
        <Popconfirm title={`Delete "${record.name}"?`} onConfirm={() => handleDelete(record.name)}>
          <Button size="small" danger>Delete</Button>
        </Popconfirm>
      ),
    },
  ];

  const roleColumns = [
    { title: "Role", dataIndex: "name", key: "name", render: (v: string) => <Tag color="blue">{v}</Tag> },
    { title: "Description", dataIndex: "description", key: "description", render: (v: string) => v || "-" },
    {
      title: "Actions",
      key: "actions",
      width: 200,
      render: (_: unknown, record: ClientRole) => (
        <Space>
          <Button size="small" onClick={() => openComposites(record.name)}>Permissions</Button>
          <Popconfirm title={`Delete role "${record.name}"?`} onConfirm={() => handleDelete(record.name)}>
            <Button size="small" danger>Delete</Button>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <>
      <Space style={{ marginBottom: 16 }}>
        <Button onClick={() => { setCreateType("permission"); setShowCreate(true); }}>
          + Permission
        </Button>
        <Button type="primary" onClick={() => { setCreateType("role"); setShowCreate(true); }}>
          + Role
        </Button>
      </Space>

      <Title level={5} style={{ marginTop: 8 }}>Permissions ({permissionsList.length})</Title>
      <Text type="secondary" style={{ display: "block", marginBottom: 8 }}>
        Granular capabilities — assigned to roles, not directly to users.
      </Text>
      <Table
        dataSource={permissionsList}
        columns={permColumns}
        rowKey="name"
        pagination={false}
        size="small"
        style={{ marginBottom: 24 }}
      />

      <Title level={5}>Roles ({rolesList.length})</Title>
      <Text type="secondary" style={{ display: "block", marginBottom: 8 }}>
        Groups of permissions — assigned to users.
      </Text>
      <Table
        dataSource={rolesList}
        columns={roleColumns}
        rowKey="name"
        pagination={false}
        size="small"
      />

      <Modal
        title={createType === "role" ? "Create Role" : "Create Permission"}
        open={showCreate}
        onCancel={() => setShowCreate(false)}
        onOk={() => form.submit()}
      >
        <Form form={form} layout="vertical" onFinish={handleCreate}>
          <Form.Item name="name" label="Name" rules={[{ required: true }]}>
            <Input placeholder={createType === "role" ? "e.g. supervisor" : "e.g. approve_application"} />
          </Form.Item>
          <Form.Item name="description" label="Description">
            <Input placeholder="Optional description" />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={`Permissions in role "${showComposites}"`}
        open={!!showComposites}
        onCancel={() => setShowComposites(null)}
        footer={null}
        width={600}
      >
        <Title level={5}>Current Permissions</Title>
        {composites.length === 0 ? (
          <Text type="secondary">No permissions assigned</Text>
        ) : (
          <Space wrap style={{ marginBottom: 16 }}>
            {composites.map((c) => (
              <Tag key={c.name} color="green">{c.name}</Tag>
            ))}
          </Space>
        )}
        <Title level={5}>Add Permissions</Title>
        <Form form={compositeForm} layout="inline" onFinish={handleAddComposites}>
          <Form.Item name="roleNames" style={{ flex: 1 }}>
            <Select
              mode="multiple"
              placeholder="Select permissions to add"
              options={permissionsList
                .filter((p) => !composites.find((c) => c.name === p.name))
                .map((p) => ({ label: p.name, value: p.name }))}
            />
          </Form.Item>
          <Form.Item>
            <Button type="primary" htmlType="submit">Add</Button>
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}

// ─── Route Tab ────────────────────────────────────────────

function RouteTab({
  productId,
  config,
  hasRoute,
  services,
  onRefresh,
}: {
  productId: string;
  config: Record<string, unknown> | null;
  hasRoute: boolean;
  services: ProductServiceDef[];
  onRefresh: () => void;
}) {
  const handleToggle = async () => {
    try {
      const result = await productsApi.toggleRoute(productId);
      message.success(`Route ${result.enabled ? "enabled" : "disabled"}`);
      onRefresh();
    } catch (err: unknown) {
      message.error((err as Error).message);
    }
  };

  if (!hasRoute && services.length === 0) {
    return <Text type="secondary">No APISIX route configured for this product.</Text>;
  }

  return (
    <>
      {hasRoute && (
        <>
          <Title level={5}>Legacy Single-Backend Route</Title>
          <Space style={{ marginBottom: 16 }}>
            <Button onClick={handleToggle}>Toggle Route</Button>
          </Space>
          <pre
            style={{
              background: "#f5f5f5",
              padding: 16,
              borderRadius: 6,
              overflow: "auto",
              maxHeight: 500,
              fontSize: 12,
            }}
          >
            {JSON.stringify(config, null, 2)}
          </pre>
        </>
      )}

      {services.length > 0 && (
        <>
          <Title level={5} style={{ marginTop: hasRoute ? 24 : 0 }}>Service Routes</Title>
          <Text type="secondary" style={{ display: "block", marginBottom: 12 }}>
            Each microservice has its own APISIX route with gateway-level RBAC.
            Use the Services tab to manage routes and rules.
          </Text>
          {services.map((svc) => (
            <div key={svc.id} style={{ marginBottom: 8 }}>
              <Tag color="blue">{svc.name}</Tag>
              <Text code>{svc.apisixRouteId}</Text>
              <Text type="secondary" style={{ marginLeft: 8 }}>
                → {svc.host}:{svc.port}{svc.basePath}
              </Text>
              <Tag style={{ marginLeft: 8 }}>{svc.ruleCount ?? 0} rules</Tag>
            </div>
          ))}
        </>
      )}
    </>
  );
}

// ─── Tenants Tab ──────────────────────────────────────────

function TenantsTab({ tenants }: { tenants: Tenant[] }) {
  const navigate = useNavigate();

  const columns = [
    {
      title: "Name",
      dataIndex: "name",
      key: "name",
      render: (text: string, record: Tenant) => (
        <a onClick={() => navigate(`/tenants/${record.id}`)}>{text}</a>
      ),
    },
    { title: "Alias", dataIndex: "alias", key: "alias" },
    {
      title: "Status",
      dataIndex: "status",
      key: "status",
      render: (s: string) => (
        <Tag color={s === "active" ? "green" : "default"}>{s}</Tag>
      ),
    },
    { title: "Plan", dataIndex: "plan", key: "plan" },
    {
      title: "Created",
      dataIndex: "createdAt",
      key: "createdAt",
      render: (v: string) => new Date(v).toLocaleDateString(),
    },
  ];

  return (
    <Table
      dataSource={tenants}
      columns={columns}
      rowKey="id"
      pagination={false}
      size="small"
    />
  );
}
