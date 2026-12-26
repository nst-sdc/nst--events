'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useCurrentUser } from '../../../../hooks/useCurrentUser';
import { 
  useQueueMonitoringStats, 
  useDeadLetters, 
  useReplayDeadLetter,
  useQueueJobs,
  useQueueJobDetail,
  useRetryQueueJob,
  DeadLetter,
  QueueJob
} from '../../../../hooks/useQueueMonitoring';

import { 
  Table, 
  Tag, 
  Card, 
  Statistic, 
  Row, 
  Col, 
  Button, 
  Alert, 
  Modal, 
  Input, 
  Space, 
  Dropdown, 
  Typography,
  Select,
  Tabs
} from 'antd';
import { 
  ReloadOutlined, 
  ExclamationCircleOutlined, 
  DownOutlined,
  EyeOutlined
} from '@ant-design/icons';

const { Text } = Typography;
const { confirm } = Modal;

export default function QueuesManagementPage() {
  const router = useRouter();
  const { data: currentUser, isLoading: isUserLoading } = useCurrentUser();
  
  const [filterType, setFilterType] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [jobStatusFilter, setJobStatusFilter] = useState<string>('');
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);

  const { 
    data: statsData, 
    isLoading: isStatsLoading,
    isError: isStatsError
  } = useQueueMonitoringStats();

  const {
    data: dlqData,
    isLoading: isDlqLoading,
    isError: isDlqError,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage
  } = useDeadLetters(filterType || undefined);

  const {
    data: jobsData,
    isLoading: isJobsLoading,
    isError: isJobsError,
    refetch: refetchJobs,
  } = useQueueJobs(jobStatusFilter || undefined);

  const {
    data: jobDetail,
    isLoading: isJobDetailLoading,
    isError: isJobDetailError,
  } = useQueueJobDetail(selectedJobId);

  const replayMutation = useReplayDeadLetter();
  const retryJobMutation = useRetryQueueJob();

  if (!isUserLoading && (!currentUser || currentUser.global_role !== 'PLATFORM_ADMIN')) {
    router.replace('/dashboard');
    return null;
  }

  const handleSearch = (value: string) => {
    setFilterType(value);
  };

  const handleReplay = (job: DeadLetter) => {
    confirm({
      title: 'Replay this dead-lettered job?',
      icon: <ExclamationCircleOutlined />,
      content: 'The job will be placed back into the processing queue.',
      okText: 'Replay',
      okType: 'danger',
      cancelText: 'Cancel',
      onOk: () => {
        return replayMutation.mutateAsync(job.id);
      },
    });
  };

  const handleRetryJob = (job: QueueJob) => {
    confirm({
      title: 'Retry this queue job?',
      icon: <ExclamationCircleOutlined />,
      content: `Job ${job.id} will be reset to PENDING with attempt count 0.`,
      okText: 'Retry Job',
      cancelText: 'Cancel',
      onOk: () => {
        return retryJobMutation.mutateAsync(job.id);
      },
    });
  };

  const allJobs = jobsData?.data || [];
  const statusColor = (status: string) => {
    switch (status) {
      case 'COMPLETED':
        return 'green';
      case 'PENDING':
        return 'blue';
      case 'PROCESSING':
        return 'processing';
      case 'FAILED':
      case 'DEAD_LETTER':
        return 'red';
      case 'RETRY_PENDING':
        return 'orange';
      default:
        return 'default';
    }
  };

  const jobColumns = [
    {
      title: 'Job ID',
      dataIndex: 'id',
      key: 'id',
      render: (id: string) => <Text code className="text-xs">{id.slice(0, 8)}…</Text>,
      width: 120,
    },
    {
      title: 'Priority',
      dataIndex: 'priority',
      key: 'priority',
      render: (prio?: string) => <Tag>{prio || 'NORMAL'}</Tag>,
      width: 100,
    },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      render: (status: string) => <Tag color={statusColor(status)}>{status}</Tag>,
      width: 140,
    },
    {
      title: 'Attempts',
      dataIndex: 'attempts',
      key: 'attempts',
      width: 90,
    },
    {
      title: 'Next Run',
      dataIndex: 'next_run_at',
      key: 'next_run_at',
      render: (text: string) => <Text className="text-xs">{new Date(text).toLocaleString()}</Text>,
    },
    {
      title: 'Created At',
      dataIndex: 'created_at',
      key: 'created_at',
      render: (text: string) => <Text className="text-xs">{new Date(text).toLocaleString()}</Text>,
    },
    {
      title: 'Actions',
      key: 'actions',
      render: (_text: unknown, record: QueueJob) => (
        <Space size="small">
          <Button size="small" icon={<EyeOutlined />} onClick={() => setSelectedJobId(record.id)}>
            Details
          </Button>
          <Button
            size="small"
            icon={<ReloadOutlined />}
            loading={retryJobMutation.isPending && retryJobMutation.variables === record.id}
            onClick={() => handleRetryJob(record)}
          >
            Retry
          </Button>
        </Space>
      ),
      width: 180,
    },
  ];

  const dlqJobs = dlqData?.pages.flatMap(page => page.data) || [];

  const columns = [
    {
      title: 'Job Type',
      dataIndex: 'payload',
      key: 'type',
      render: (payload: unknown) => {
        const type = (payload as { job_type?: string })?.job_type || 'UNKNOWN';
        return <Tag color="geekblue">{type}</Tag>;
      },
    },
    {
      title: 'Created At',
      dataIndex: 'created_at',
      key: 'created_at',
      render: (text: string) => <Text className="text-xs">{new Date(text).toLocaleString()}</Text>,
    },
    {
      title: 'Last Attempt',
      dataIndex: 'updated_at',
      key: 'updated_at',
      render: (text: string) => <Text className="text-xs">{new Date(text).toLocaleString()}</Text>,
    },
    {
      title: 'Attempts',
      dataIndex: 'attempt_count',
      key: 'attempt_count',
      width: 100,
    },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      render: (status: string) => <Tag color="red">{status}</Tag>,
    },
    {
      title: 'Actions',
      key: 'actions',
      render: (_text: unknown, record: DeadLetter) => {
        const items = [
          {
            key: 'replay',
            label: 'Replay',
            icon: <ReloadOutlined />,
            onClick: () => handleReplay(record),
          }
        ];
        return (
          <Dropdown menu={{ items }} trigger={['click']}>
            <Button size="small">
              Actions <DownOutlined />
            </Button>
          </Dropdown>
        );
      },
      width: 120,
    },
  ];

  const expandedRowRender = (record: DeadLetter) => {
    return (
      <div className="bg-gray-50 dark:bg-gray-900/60 p-4 border border-gray-200 dark:border-gray-800 rounded text-xs space-y-4">
        <div>
          <strong className="block text-gray-700 dark:text-gray-300 mb-1">Last Error:</strong>
          <pre className="bg-white dark:bg-[#1a0507] text-red-600 dark:text-red-400 p-2 rounded border border-gray-200 dark:border-red-900/50 overflow-auto max-h-40 whitespace-pre-wrap font-mono">
            {record.last_error || 'No error details recorded.'}
          </pre>
        </div>
        <div>
          <strong className="block text-gray-700 dark:text-gray-300 mb-1">Payload:</strong>
          <pre className="bg-white dark:bg-[#0d1117] text-gray-900 dark:text-[#e6edf3] p-2 rounded border border-gray-200 dark:border-[#30363d] overflow-auto max-h-40 font-mono">
            {record.payload ? JSON.stringify(record.payload, null, 2) : 'No payload'}
          </pre>
        </div>
      </div>
    );
  };

  return (
    <div style={{ maxWidth: 1200, margin: '0 auto' }}>
      <div style={{ marginBottom: 24 }}>
        <Typography.Title level={4} style={{ margin: 0 }}>Queues & Dead Letters</Typography.Title>
        <Typography.Text type="secondary" style={{ fontSize: 13 }}>
          Monitor asynchronous jobs, failures, and dead-lettered operations.
        </Typography.Text>
      </div>

      {isStatsError && (
        <Alert
          title="Failed to load queue summary."
          type="error"
          showIcon
          style={{ marginBottom: 24 }}
        />
      )}

      {/* Queue Summary */}
      <Row gutter={[16, 16]} style={{ marginBottom: 24 }}>
        <Col xs={12} sm={6}>
          <Card size="small" styles={{ body: { background: 'var(--ant-color-bg-layout)' } }}>
            <Statistic 
              title="Pending" 
              value={statsData?.pending_count ?? '-'} 
              loading={isStatsLoading} 
            />
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card size="small" styles={{ body: { background: 'var(--ant-color-info-bg)' } }}>
            <Statistic 
              title="Processing" 
              value={statsData?.processing_count ?? '-'} 
              loading={isStatsLoading} 
            />
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card size="small" styles={{ body: { background: 'var(--ant-color-warning-bg)' } }}>
            <Statistic 
              title="Failed" 
              value={statsData?.failed_count ?? '-'} 
              loading={isStatsLoading} 
            />
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card size="small" styles={{ body: { background: 'var(--ant-color-error-bg)' } }}>
            <Statistic 
              title="Dead Lettered" 
              value={statsData?.dead_letter_count ?? '-'} 
              loading={isStatsLoading} 
              styles={{ content: { color: 'var(--ant-color-error)' } }}
            />
          </Card>
        </Col>
      </Row>

      <Tabs
        defaultActiveKey="dead-letters"
        items={[
          {
            key: 'dead-letters',
            label: 'Dead-Lettered Jobs',
            children: (
              <>
                {isDlqError && (
                  <Alert
                    title="Failed to load dead-lettered jobs."
                    type="error"
                    showIcon
                    style={{ marginBottom: 16 }}
                  />
                )}
                <Card size="small" variant="borderless" styles={{ body: { padding: 0 } }}>
                  <div style={{ padding: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--ant-color-border-secondary)' }}>
                    <Text strong>Dead-Lettered Jobs</Text>
                    <Space>
                      {filterType && (
                        <Button type="link" size="small" onClick={() => { setSearchQuery(''); setFilterType(''); }}>
                          Clear Filters
                        </Button>
                      )}
                      <Input.Search
                        placeholder="Filter by Job Type"
                        allowClear
                        onSearch={handleSearch}
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        style={{ width: 250 }}
                      />
                    </Space>
                  </div>
                  <Table
                    dataSource={dlqJobs}
                    columns={columns}
                    rowKey="id"
                    loading={isDlqLoading}
                    pagination={false}
                    size="small"
                    expandable={{
                      expandedRowRender,
                      expandRowByClick: true,
                    }}
                    locale={{
                      emptyText: filterType ? 'No dead-lettered jobs match your filters.' : 'No dead-lettered jobs.',
                    }}
                  />
                  {hasNextPage && (
                    <div style={{ padding: 16, textAlign: 'center', borderTop: '1px solid var(--ant-color-border-secondary)' }}>
                      <Button 
                        onClick={() => fetchNextPage()} 
                        loading={isFetchingNextPage}
                      >
                        Load More
                      </Button>
                    </div>
                  )}
                </Card>
              </>
            ),
          },
          {
            key: 'jobs',
            label: 'All Queue Jobs',
            children: (
              <>
                {isJobsError && (
                  <Alert
                    title="Failed to load queue jobs."
                    type="error"
                    showIcon
                    style={{ marginBottom: 16 }}
                  />
                )}
                <Card size="small" variant="borderless" styles={{ body: { padding: 0 } }}>
                  <div style={{ padding: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--ant-color-border-secondary)' }}>
                    <Text strong>Notification Queue Jobs</Text>
                    <Space>
                      <Select
                        allowClear
                        placeholder="Filter by status"
                        value={jobStatusFilter || undefined}
                        onChange={(val) => setJobStatusFilter(val || '')}
                        style={{ width: 180 }}
                        options={[
                          { label: 'PENDING', value: 'PENDING' },
                          { label: 'PROCESSING', value: 'PROCESSING' },
                          { label: 'RETRY_PENDING', value: 'RETRY_PENDING' },
                          { label: 'FAILED', value: 'FAILED' },
                          { label: 'DEAD_LETTER', value: 'DEAD_LETTER' },
                          { label: 'COMPLETED', value: 'COMPLETED' },
                        ]}
                      />
                      <Button icon={<ReloadOutlined />} onClick={() => void refetchJobs()}>
                        Refresh
                      </Button>
                    </Space>
                  </div>
                  <Table
                    dataSource={allJobs}
                    columns={jobColumns}
                    rowKey="id"
                    loading={isJobsLoading}
                    pagination={{ pageSize: 20 }}
                    size="small"
                    locale={{
                      emptyText: jobStatusFilter ? 'No queue jobs match the selected status.' : 'No queue jobs found.',
                    }}
                  />
                </Card>
              </>
            ),
          },
        ]}
      />

      <Modal
        title="Queue Job Details"
        open={Boolean(selectedJobId)}
        onCancel={() => setSelectedJobId(null)}
        width={680}
        footer={[
          <Button key="close" onClick={() => setSelectedJobId(null)}>
            Close
          </Button>,
          jobDetail && (
            <Button
              key="retry"
              type="primary"
              icon={<ReloadOutlined />}
              loading={retryJobMutation.isPending}
              onClick={() => handleRetryJob(jobDetail)}
            >
              Retry Job
            </Button>
          ),
        ]}
      >
        {isJobDetailLoading ? (
          <Text type="secondary">Loading job details…</Text>
        ) : isJobDetailError || !jobDetail ? (
          <Alert title="Failed to load job details." type="error" showIcon />
        ) : (
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <div><strong>ID:</strong> <Text code>{jobDetail.id}</Text></div>
              <div><strong>Status:</strong> <Tag color={statusColor(jobDetail.status)}>{jobDetail.status}</Tag></div>
              <div><strong>Priority:</strong> {jobDetail.priority || 'NORMAL'}</div>
              <div><strong>Attempts:</strong> {jobDetail.attempts}</div>
              <div><strong>Next Run:</strong> {new Date(jobDetail.next_run_at).toLocaleString()}</div>
              <div><strong>Created:</strong> {new Date(jobDetail.created_at).toLocaleString()}</div>
            </div>
            <div>
              <strong className="block mb-1">Last Error:</strong>
              <pre className="bg-gray-50 dark:bg-[#1a0507] text-red-600 dark:text-red-400 p-2 rounded border border-gray-200 dark:border-red-900/50 overflow-auto max-h-40 whitespace-pre-wrap font-mono">
                {jobDetail.last_error || 'No error recorded.'}
              </pre>
            </div>
            <div>
              <strong className="block mb-1">Payload:</strong>
              <pre className="bg-gray-50 dark:bg-[#0d1117] text-gray-900 dark:text-[#e6edf3] p-2 rounded border border-gray-200 dark:border-[#30363d] overflow-auto max-h-60 font-mono">
                {jobDetail.payload ? JSON.stringify(jobDetail.payload, null, 2) : 'No payload'}
              </pre>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
